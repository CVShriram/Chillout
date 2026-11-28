# Hangout App - Development Progress

**Status:** complete-app integration (deployment-ready)
**Date:** 2026-11-28

## Phase 0: Audit
- Explored repo layout (mobile/ Expo SDK 57, backend/ FastAPI + PostgreSQL + PostGIS)
- Identified root cause: `mobile/src/app/my-hangouts.tsx` was a duplicate NativeTabs navigator, not a real screen
- Confirmed backend `/activities/me` contract and DB schema (verified live)

## Phase 1: Fixes
### Backend
- Rewrote `GET /activities/me` to return `{created, joined, incoming_requests, pending_requests, past}` with correct filtering (upcoming/past, roles, pending counts)
- Hardened `express_interest` (reset accepted→pending when membership missing), added `SELECT ... FOR UPDATE` row locks in accept/join flows for safety
- Made `JWT_SECRET_KEY` configurable via env (pinned to `.env`), enabled CORS in `backend/app/main.py`
- Removed dead `intrests.py`
- Added `backend/schema.sql` (DB dump) and `backend/requirements.txt` (pinned deps)
- Added `backend/tests/test_my_hangouts.py` (20 E2E tests) — all pass

### Mobile
- Created `mobile/src/lib/api.ts` with runtime API base URL detection (hostUri override, EXPO_PUBLIC_API_URL, Android emulator 10.0.2.2 fallback, localhost) plus token helpers and `ApiError`
- Rewrote `mobile/src/app/my-hangouts.tsx` as real screen with sections: Created by Me, Joined Hangouts, Requests to Review (incoming), Pending Requests, Past Hangouts; includes refresh, loading/empty/error/sign-in states, accept/reject actions
- Migrated `index.tsx`, `create.tsx`, `activity/[id].tsx` to use shared API client; fixed missing `Authorization` header on interest request in activity detail
- Restyled screens consistently with white theme

### Quality
- TypeScript (`mobile/tsconfig.json`): `npx tsc --noEmit` passes (0 errors)
- Backend tests: `python backend/tests/test_my_hangouts.py` passes (20/20)

## Phase 2: Authentication & Account Management
### Backend
- Added `POST /auth/change-password` (verifies current password, rejects reuse and short passwords with 400/422)
- Added `backend/tests/test_auth.py` (17 E2E tests) — all pass

### Mobile
- Added `AuthContext` (`mobile/src/lib/auth-context.tsx`): global `token`/`user` state, `signIn`, `signUp`, `signOut`, `refreshUser`, `updateProfile`, `changePassword`, session restore on cold start
- Token storage now uses `expo-secure-store` on native with `AsyncStorage` fallback on web (`mobile/src/lib/api.ts`)
- Global 401 handling: any authenticated request returning 401 signs the user out app-wide
- Extracted reusable `AuthForm` (`mobile/src/components/auth-form.tsx`) used by Home + Profile
- New **Profile tab** (`mobile/src/app/profile.tsx`): view account, edit name/bio, change password, **Sign Out** (unblocks switching/creating accounts)
- Generated `profile` tab icon (pure-stdlib PNG)
- Home screen now consumes `AuthContext` instead of managing its own token state
- `_layout.tsx` wrapped in `AuthProvider`

### Quality
- Mobile `tsc --noEmit`: 0 errors
- Backend: `test_auth.py` 17/17, `test_my_hangouts.py` 20/20

## Phase 3: Create-screen date & time picker
- Added `@react-native-community/datetimepicker` (Expo Go–compatible, SDK 57)
- New reusable `mobile/src/components/date-time-field.tsx`: native calendar/clock picker
  - Android: native date dialog → native time dialog
  - iOS: inline date & time picker in a modal
  - Web: text fallback
- Create screen now picks the start time from a calendar instead of typing it, and blocks past times
- Removed the old brittle manual date parser

## Phase 3.1: Create-screen visibility & hangout discovery
### Create screen theming
- Converted the whole Create screen from the old dark brown/gold palette to the white theme
- Fixed invisible date/time field text: locked app to light mode (`userInterfaceStyle: "light"`) and forced the native iOS picker to `themeVariant="light"` with dark text

### Discovery bug (created hangout was invisible to everyone)
- Root cause: `GET /activities/nearby` only returned activities with a finalized location (`location_finalized = TRUE AND location IS NOT NULL`), but the Create screen sends only a location *name* (no coordinates), so new hangouts never appeared — including on Home, which uses fixed coordinates
- `GET /activities/nearby` now also returns hangouts without a finalized location (with `distance_km: null`), ordered `distance ASC NULLS LAST, start_time ASC`
- Fixed a related bug: the typed location name was discarded on create when no coordinates were supplied (the non-finalized INSERT omitted `location_name`)
- Home card shows the location name / "Location to be decided" when distance is unknown instead of crashing
- Added `backend/tests/test_discovery.py` (7 E2E tests) — all pass

### Quality
- Mobile `tsc --noEmit`: 0 errors
- Backend: `test_discovery.py` 7/7, `test_my_hangouts.py` 20/20, `test_auth.py` 17/17

## Phase 4: Real locations (device GPS + map picker)
### Dependencies / config
- Added `expo-location` and `react-native-maps` (both Expo Go compatible in SDK 57; no API key needed in Expo Go)
- Added the `expo-location` config plugin with a when-in-use permission message

### New building blocks (mobile)
- `mobile/src/lib/geo.ts`: permission + current position helpers, reverse geocoding to a short place name, coordinate formatting
- `mobile/src/lib/location-context.tsx`: `LocationProvider` / `useViewerLocation()` — the viewer's browsing location, persisted in AsyncStorage
- `mobile/src/components/map-picker.tsx` (fallback) + `map-picker.native.tsx` (react-native-maps on iOS/Android): a full-screen map with a fixed centre pin; drag the map to set the spot, live reverse-geocoded name (editable), "Use my current location", and confirm. Shared props in `map-picker.types.ts`
- `_layout.tsx` wrapped in `LocationProvider`

### Home (discovery feed)
- The viewer must set their location before browsing: a full-screen gate offers "Use my current location" (device GPS) or "Choose on map"
- Nearby is now queried with the viewer's real coordinates (radius 25 km) instead of fixed coords, so plans are shown **closest first**
- A location bar in the header shows the current location and lets the user change it

### Create
- Location is now chosen on the map (accurate coordinates + resolved name) instead of typed; `latitude`/`longitude` are sent so hangouts get a real, finalized location and sort correctly by distance for other users

### Quality
- Mobile `tsc --noEmit`: 0 errors
- Backend: `test_discovery.py` 7/7, `test_my_hangouts.py` 20/20, `test_auth.py` 17/17
- Not verifiable in this environment: on-device map rendering / GPS (needs a real device or emulator with location)

## Phase 5: Home feed — vertical scroll (replaces swipe cards)
### Home
- Replaced the Tinder-style swipe deck with a **vertical scrolling feed** of hangout cards
- Each card shows type, title, description, location, time, members, and distance, with two actions:
  - **"♥ I'm interested"** — sends interest via `POST /activities/{id}/interest`; shows an inline spinner while in flight and switches to a disabled "Requested ✓" state once sent
  - **"Details"** — opens the full hangout screen (`/activity/[id]`)
- Removed the swipe deck logic (`Animated`, `PanResponder`, `position`, `currentIndex`, `swipeCard`/`resetCardPosition`, swipe threshold, rotate/opacity interpolations) and the swipe action buttons
- Added pull-to-refresh and a "No hangouts nearby" empty state with a "Show All" reset
- Fixes an earlier bug where swiping right to express interest could leave the card stuck offset

### Quality
- Mobile `tsc --noEmit`: 0 errors

## Phase 6: Place search in the location picker (Rapido-style)
### Search
- The location picker now has a **search box**: type a club/business name, landmark, area, city or road and live suggestions appear as you type (results also on Enter)
- Each suggestion shows the place name, a short address and its **distance from you**; results are sorted **closest first**, so a chain's nearest branch is preferred
- Tapping a suggestion drops the pin on it and animates the map; the map stays draggable to fine-tune, and "Use my current location" is still available
- Backed by the free OpenStreetMap **Photon** service (`searchPlaces()` in `mobile/src/lib/geo.ts`) — no API key needed. It resolves business/POI names, landmarks, towns, roads and addresses
- Results are restricted to a **bounding box (~60 km) around you**, so the search stays local instead of surfacing same-named places in other cities/countries; if nothing is found locally it falls back to a worldwide search sorted nearest-first. Duplicate hits are de-duplicated
- Create now defaults the picker to your browsing location, so "closest" is relative to you
- The web/no-maps fallback picker also supports search (fills name + coordinates)

### Quality
- Mobile `tsc --noEmit`: 0 errors

### Notes
- Photon's public endpoint (`https://photon.komoot.io`) is a free demo service. Before heavy production use, self-host Photon or swap `searchPlaces()` for Google Places; the UI is provider-agnostic

## Phase 7: Hangout community (chat, polls, album, checklist, planless)
### Backend
- New migration runner `backend/migrate.py` + `backend/migrations/*.sql` (tracks applied files in `schema_migrations`). `001_activity_community.sql` adds the community tables and makes `activities.start_time` nullable (planless hangouts)
- New tables: `activity_messages` (chat), `activity_polls` / `activity_poll_options` / `activity_poll_votes` (polls), `activity_media` (shared album), `activity_checklist_items` (prep list)
- New routes (`community.py`, `media.py`, mounted in `main.py`; uploads served from `backend/uploads` at `/media`):
  - `GET /activities/{id}/members` (members only; includes creator flag)
  - `GET/POST /activities/{id}/messages` (group chat, `?after=` for incremental polling)
  - `POST /activities/{id}/polls`, `POST /activities/{id}/polls/{poll_id}/vote` (single-choice toggle, or multi when `allow_multiple`)
  - `GET/POST /activities/{id}/checklist`, `PATCH/DELETE /activities/{id}/checklist/{item_id}`
  - `GET/POST /activities/{id}/media` (multipart upload, 25 MB cap), `DELETE /activities/{id}/media/{media_id}`
- All community actions require membership (`require_member`); non-members get 403
- Planless create: `POST /activities/` now accepts an optional `start_time` and `activity_type` (defaults to "Hangout"); `is_planning` is returned (`start_time IS NULL`)
- `GET /activities/{id}` now also returns `creator_name` and `is_planning`; `/nearby`, `/`, and `/me` include `is_planning`; `/me` keeps planless hangouts in Created/Joined
- Added `python-multipart` to requirements; `schema.sql` updated

### Mobile
- Added `expo-image-picker` (~57.0.20) with a photos/camera permission config plugin in `app.json`
- `src/lib/hangout-types.ts`: shared types for activity, members, chat messages, polls, album, checklist
- `src/lib/api.ts`: added `resolveMediaUrl()` and `uploadActivityMedia()` (multipart upload with bearer auth)
- Rebuilt `src/app/activity/[id].tsx` in the white theme: fetches the activity, detects membership (members-only tabs vs. guest view), renders a Chat/Album/Checklist/Info tab bar for members and an info + join view for guests
- New components under `src/components/hangout/`:
  - `chat-panel.tsx` — group chat with 4s polling (incremental `?after=`), text messages, and an IG-style poll composer + tappable poll cards (single-choice toggle)
  - `album-panel.tsx` — shared album grid; pick/upload photos & videos via `expo-image-picker`, video tiles open externally, delete your own uploads
  - `checklist-panel.tsx` — prep list with add/toggle/delete (author or host can delete)
  - `info-panel.tsx` — hero, details, planning badge, hosted-by, members list, and join CTA for guests
- `src/app/create.tsx`: **planless mode** toggle ("Just an idea — no time yet") makes time/location/type optional; omits `start_time` so the hangout is created in the planning stage

### Quality
- Backend tests all pass: `test_community.py` 39/39, `test_discovery.py` 7/7, `test_my_hangouts.py` 20/20, `test_auth.py` 17/17
- TypeScript (`mobile/tsconfig.json`): `tsc --noEmit` passes (0 errors)

## Phase 8: Explore tab wired to real data
### Backend
- `GET /activities/` now accepts an optional `activity_type` query param (comma-separated, case-insensitive) matching the filter already supported by `/activities/nearby`; `GET /activities/` returns all hangouts when omitted
- Extended `backend/tests/test_discovery.py` with full-list filter cases — 10/10 pass

### Mobile
- Replaced the hardcoded `SAMPLE_PLANS` in `mobile/src/app/(tabs)/explore.tsx` with live data:
  - Uses the viewer's location from `LocationProvider` and queries `/activities/nearby?…&radius_km=50`; falls back to `GET /activities/` (all hangouts) when no location is set
  - Category chips map to real `activity_type` values (server-side filter); free-text search filters by title/type/place
  - Cards show type, join count, place, time/stage and distance (when known); tapping a card opens `/activity/[id]`
  - Added loading, error (with retry), empty, and pull-to-refresh states

### Quality
- Mobile `tsc --noEmit`: 0 errors
- Backend: `test_discovery.py` 10/10, `test_community.py` 39/39, `test_my_hangouts.py` 20/20, `test_auth.py` 17/17

## Phase 9: Host controls (remove member / cancel hangout)
### Backend
- `DELETE /activities/{id}/members/{member_id}` (`community.py`) — host-only; rejects removing the host (400) and non-members (404); non-hosts get 403
- `DELETE /activities/{id}` (`activities.py`) — host-only "cancel hangout"; deleting the activity cascades to members, chat, polls, album rows and checklist items (all FKs are `ON DELETE CASCADE`), and album files are removed from disk best-effort
- New `backend/tests/test_member_management.py` (14 E2E tests) — all pass

### Mobile
- `InfoPanel` (`mobile/src/components/hangout/info-panel.tsx`): the host now sees a **Remove** button on each non-host member row (with a spinner while in flight) and a **Host controls → Cancel hangout** action with a destructive confirm
- `activity/[id].tsx`: `removeMember` calls the new endpoint and updates the member list / count locally; `cancelHangout` confirms, deletes, then returns to My Hangouts

### Quality
- Mobile `tsc --noEmit`: 0 errors
- Backend: `test_member_management.py` 14/14, `test_community.py` 39/39, `test_discovery.py` 10/10, `test_my_hangouts.py` 20/20, `test_auth.py` 17/17

## Phase 10: Communities (groups with announcement feeds + events)
### Product decisions
- Communities are **public to read, join to interact**
- Event registration supports **both** in-app RSVP **and** an optional external link
- An event post is **linked to a real Hangout**: registering joins that hangout, so it also appears in Explore and gains chat/album features
- Posts can carry **multiple images**

### Backend
- New migration `002_communities.sql`: `communities`, `community_members` (role `admin`/`member`), `community_posts` (kind `update`/`event`, optional linked `activity_id`, `start_time`, `location_name`, `external_url`), `community_post_images`, plus indexes
- New public/optional auth dependency `get_optional_user` in `auth.py` — returns `None` instead of 401 when no token, so public reads can still personalise `is_member`/`is_admin`
- New router `communities.py` mounted in `main.py`:
  - `GET /communities` (`?q=`, `?mine=true`), `POST /communities`, `GET /communities/{id}` (public)
  - `POST /{id}/join`, `DELETE /{id}/leave` (owner cannot leave), `GET /{id}/members`
  - `POST/DELETE /{id}/admins/{member_id}` (promote/demote; owner cannot be demoted)
  - `GET /{id}/feed` (public), `POST /{community_id}/posts` (multipart, admins only, ≤6 images, 25 MB each), `DELETE /{community_id}/posts/{post_id}` (admin or author)
  - `POST/DELETE /{id}/posts/{post_id}/register` — event RSVP (members only, capacity-checked, idempotent)
- Creating an `event` post also creates an `activities` row (creator auto-joined) and links it; deleting the event post deletes the linked hangout
- New `backend/tests/test_communities.py` — 46 E2E tests, all pass

### Mobile
- New Communities tab (`(tabs)/communities.tsx`) — public feed of communities with search, member/admin badges and a create button; also wired into `app-tabs.tsx` (native) and `app-tabs.web.tsx`
- `community/new.tsx` — create a community (name, city, description)
- `community/[id].tsx` — community detail with join/leave, an admin-only composer (update or event, multiple images via `expo-image-picker`) and a feed of updates + events; events show time/place, an optional external RSVP link, an in-app Register/Going toggle, and an "Open hangout" link into the linked activity
- `api.ts`: new `createCommunityPost()` (multipart via the existing XMLHttpRequest path) so events can carry images
- `hangout-types.ts`: `Community`, `CommunityPost`, `CommunityMember(sResponse)` types
- Root stack registers `community/[id]` and `community/new`
- New Communities tab added to both native and web tab bars

### Quality
- Mobile `tsc --noEmit`: 0 errors
- Backend: `test_communities.py` 46/46


## Phase 11: Finalize planless hangouts + leave hangout
### Backend
- Added `PATCH /activities/{id}/schedule` (host-only) to set or change `start_time`:
  - Rejects past times with 400, non-hosts with 403, unknown hangouts with 404
  - Stores UTC and returns `is_planning: false`, so a planning-stage hangout becomes a normal scheduled hangout (and starts appearing/ordering correctly in feeds)
- New `backend/tests/test_planning.py` (15 E2E tests) — all pass

### Mobile
- New `mobile/src/lib/date.ts` with `parseServerDate()`: the API serialises UTC `timestamp without time zone` values without a `Z`, which previously made every displayed time shift by the device's UTC offset. All screens/panels now parse API datetimes through this helper
- `InfoPanel` host controls now include **Set a date & time** (planning) / **Change date & time** (scheduled), rendering the shared `DateTimeField` inline with Save/Cancel
- `activity/[id].tsx` calls the new schedule endpoint, updates the hangout in place, and shows a confirmation
- Non-host members now get a **Leave hangout** action (`DELETE /activities/{id}/leave`) with a destructive confirm

### Quality
- Mobile `tsc --noEmit`: 0 errors
- Backend: `test_planning.py` 15/15, plus the full suite (161 total)

## Phase 12: Expo SDK 58 upgrade (iOS Expo Go compatibility)
Expo Go on the App Store only supports the latest SDK (58), so the mobile app was upgraded from SDK 57.
### Changes
- `expo` 57.0.20 → 58.0.22, React Native 0.86.3 → 0.88.1, React/React DOM 19.2.3 → 19.3.0
- All `expo-*` packages bumped to their SDK 58 ranges; `react-native-gesture-handler` 3.3, `react-native-reanimated` 4.7.1, `react-native-screens` 4.30.1, `react-native-maps` 1.29.11, `react-native-worklets` 0.13.0, `@react-native-community/datetimepicker` 9.2.1
- Regenerated `package-lock.json` with a clean install (`npx expo install --check` reports everything up to date)
- Adopted React Native 0.88's strict TypeScript API:
  - `chat-panel.tsx` scroll ref is now `ScrollViewInstance`
  - `TabButton` no longer forwards the slot `ref` to `Pressable` (strict ref typing)
  - `useColorScheme()` no longer returns `"unspecified"`, so `useTheme`/`app-tabs.web.tsx` now fall back with `scheme === "dark" ? "dark" : "light"`
### Quality
- `npx expo-doctor`: 20/20 checks pass
- Mobile `tsc --noEmit`: 0 errors
- `npx expo export --platform ios` and `--platform web` both bundle successfully
- Web output stays static (`app.json` sets `web.output: "static"`), so no server-rendering changes were needed

## Phase 13: Free-form hangout types
The fixed "Coffee / Football / Sports" list is now only a set of suggestions.
### Mobile
- New `mobile/src/lib/activity-types.ts`: shared presets, a much wider emoji lookup for custom names (books, pottery, karaoke, hiking, yoga, pets, ...), `normalizeActivityType()` and case-insensitive `mergeActivityTypes()`
- Create screen has a **Something else ✨** card that reveals a text input (up to 40 characters); the live preview and posted `activity_type` use the typed value
- Explore filter chips and Home's filter panel now grow automatically to include custom types seen in the feeds
- Custom type validation: a name is required for scheduled hangouts, and commas are replaced with spaces so the comma-separated multi-select filters keep working
### Backend
- `POST /activities/` normalises `activity_type` the same way (whitespace collapsed, commas removed, blank → `Hangout`)
- New `backend/tests/test_custom_activity_type.py` (18 E2E tests) covering round-trip, case-insensitive filtering, multi-select, normalisation, and the 100-character limit
### Quality
- Mobile `tsc --noEmit`: 0 errors
- All 8 backend test suites pass; iOS bundle exports successfully

## Phase 14: Complete-app integration and deployment readiness
### Backend
- Community administration:
  - `PATCH /communities/{id}` (admin) and `DELETE /communities/{id}` (owner only)
  - `DELETE /communities/{id}/members/{member_id}` (admin; owner cannot be removed)
  - Community payloads now include `is_owner`, so the UI can hide owner-only controls
- Account recovery:
  - `POST /auth/forgot-password` mails a hashed six-digit code (15-minute expiry, 60-second resend throttle, five attempts)
  - `POST /auth/reset-password` exchanges the code for a new password and invalidates push tokens
  - Unknown emails get the same response; `dev_code` is returned only in local development without SMTP
- Push notifications:
  - `POST/DELETE /auth/push-token` manages Expo tokens
  - Chat messages and poll creation notify members best-effort; stale tokens are removed automatically
  - Push payloads deep link to `/activity/{id}`
- New `backend/app/config.py`: production requires a strong `JWT_SECRET_KEY` and explicit `ALLOWED_ORIGINS`; development defaults remain unchanged
- New migration `003_account_recovery_and_push.sql` (OTP columns defensively + `user_push_tokens`)
- New test suites: `test_community_admin.py`, `test_password_reset.py`, `test_push_notifications.py`

### Mobile
- `forgot-password.tsx`: request code, enter code, set a new password; linked from `AuthForm`
- `expo-video`: album videos now play inline with native controls and fullscreen
- `expo-notifications`: foreground handler, Expo push token registration on sign-in, token cleanup on sign-out, notification-tap deep links
- `community-manager.tsx`: members list, promote/demote, remove, edit details, owner delete
- Deployment config: `eas.json` (including `apk` direct-install profile), app identity (bundle ID/package/scheme), notification config plugin, `.env.example` files, `DEPLOYMENT.md`
- Render Blueprint (`render.yaml`) and `backend/bootstrap_database.py` for one-command Supabase setup
- All Expo SDK 58 dependencies aligned to the versions reported by `npx expo install --check`

### Quality
- Backend: all 11 suites pass (219 tests total)
- Mobile: `npx tsc --noEmit` 0 errors, `npx expo-doctor` 20/20, iOS and web exports succeed

## Next Steps
- Create a GitHub remote and push, then deploy `render.yaml` on Render and bootstrap the Supabase database with `backend/bootstrap_database.py`
- Supply Expo/EAS credentials, set `EXPO_PUBLIC_API_URL`, build the Android `apk` profile and share the download link; deploy the Render static website for iPhone (Add to Home Screen)
- Configure SMTP on the deployed API so password recovery works for real users
- Verify map/GPS, camera/photo upload, in-app video and notification taps on a real device
- Move uploaded media to persistent/object storage if the chosen host has an ephemeral filesystem

## Known Notes
- Backend must run from repo root: `uvicorn backend.app.main:app`
- Endpoint is `GET /activities/me` (not `/activities/my`)
- Times are stored as UTC in `timestamp without time zone`; the API returns them without `Z`, so mobile must use `parseServerDate()`
- Remote push is unavailable in Android Expo Go (SDK 53+); use an EAS development/production build. iOS local notifications work in Expo Go.
- Tests create temporary users and clean up afterwards
