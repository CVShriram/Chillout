# Hangout App - Development Progress

**Commit:** 3d856ad  
**Date:** 2026-10-19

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

## Next Steps
- Photo/video playback in-app (currently videos open via the OS)
- Push notifications for chat/poll activity
- My Hangouts: member management (view/remove members, cancel hangout)
- Explore screen: replace hardcoded `SAMPLE_PLANS` with real API data
- Optional: forgot-password / OTP email verification (schema columns already exist)
- Verify the map/GPS flow on a real device (not possible in current environment)

## Known Notes
- Backend must run from repo root: `uvicorn backend.app.main:app`
- Endpoint is `GET /activities/me` (not `/activities/my`)
- Tests create temporary users and clean up afterwards
