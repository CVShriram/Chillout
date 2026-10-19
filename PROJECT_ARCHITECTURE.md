# Hangout App - Project Architecture

## High-level Overview
Hangout is a two-part app:
- **Backend** (FastAPI, PostgreSQL 18 + PostGIS) exposes auth + activities + interests/membership + community (chat, polls, shared album, checklist) endpoints
- **Mobile** (Expo React Native SDK 57, Expo Router, TypeScript) is the user-facing app

Repo root: `C:\Users\DELL\Desktop\hangout-app`

## Backend (`backend/`)
**Entrypoint:** `backend/app/main.py` creates FastAPI app, registers routers (`auth`, `interests`, `activities`, `community`, `media`), adds `CORSMiddleware` (allow all origins for dev), and mounts `/media` as `StaticFiles` serving `backend/uploads`. Routes at runtime (lazy flattening in this FastAPI version) still work as mounted.

**Database:** `backend/app/database.py` loads `.env` from `backend/.env` via `load_dotenv(backend/.env)` and returns `psycopg2` connections to `DATABASE_URL`. Schema in `backend/schema.sql` (PostGIS extension + tables `users`, `interests`, `user_interests`, `activities`, `activity_members`, `activity_interests`, plus community tables `activity_messages`, `activity_polls`, `activity_poll_options`, `activity_poll_votes`, `activity_media`, `activity_checklist_items`).

**Migrations:** `backend/migrate.py` applies every `backend/migrations/*.sql` once, tracking applied files in `schema_migrations`. Run `backend\venv\Scripts\python.exe backend\migrate.py` from repo root. `001_activity_community.sql` adds the community tables and makes `activities.start_time` nullable (planless hangouts).

**Storage:** `backend/app/storage.py` defines `MEDIA_ROOT = backend/uploads` (git-ignored). Uploaded album files live in `backend/uploads/{activity_id}/` and are served at `/media/{activity_id}/{filename}`.

**Auth:** `backend/app/routes/auth.py` (prefix `/auth`)
- Passwords: `pwdlib.PasswordHash.recommended()` (Argon2id/secure)
- JWT: HS256 via `PyJWT`, `SECRET_KEY` from `JWT_SECRET_KEY` env (dev fallback), expires 60 min. `get_current_user()` uses `HTTPBearer` and returns `user_id` (int)
- Endpoints: `POST /register`, `POST /login` (returns `access_token`), `GET /me`, `PATCH /me` (name/bio), `POST /change-password` (verifies current password; wrong current = 400, short new = 422, reuse = 400)

**Activities:** `backend/app/routes/activities.py` (prefix not set; endpoints are `/activities/*`)
- `POST /activities/` — create activity; creator auto-joins as member. Supports optional pre-finalized location (lat/lon + location_name) using PostGIS `ST_SetSRID(ST_MakePoint(long,lat),4326)::geography`
- `GET /activities/` — list all activities (simple)
- `GET /activities/nearby` — nearby via PostGIS `ST_DWithin` + distance ordering
- `GET /activities/me` — **My Hangouts** contract (contract as implemented):
  - `created`: upcoming activities hosted by me (`start_time >= (NOW() AT TIME ZONE 'UTC')`) with `member_count` and `pending_count` (pending interests)
  - `joined`: upcoming activities I am a member of where `creator_id != me` with `member_count`
  - `incoming_requests`: pending interests on activities I created (includes `user_id`, `user_name`, `activity_title`, `activity_type`, `start_time`, `created_at`)
  - `pending_requests`: my own pending interests on activities created by others (`activity_id`, `activity_title`, `activity_type`, `start_time`, `status`)
  - `past`: activities I hosted or joined with `start_time < (NOW() AT TIME ZONE 'UTC')` with `role` (`creator`/`member`)
- `GET /activities/{id}` — activity details
- `POST /activities/{id}/interest` — express interest (self-interest blocked, duplicates blocked). If interest was `accepted` but membership missing, resets to `pending`
- `GET /activities/{id}/interests` — list interests on activity
- `POST /activities/{id}/interests/{interested_user_id}/accept` — accept (only creator; uses `SELECT ... FOR UPDATE` on activity + interest; checks capacity before adding member; marks interest accepted, inserts member row)
- `POST /activities/{id}/interests/{interested_user_id}/reject` — reject (only creator)
- `POST /activities/{id}/join` — join directly if open/capacity/eligibility (locks activity row)
- `DELETE /activities/{id}/leave` — leave; removes member row (does not delete activity; may affect accepted state if previously accepted)
- `PATCH /activities/{id}/location` — finalize/update location
- `GET /activities/{id}/recommended-users` — recommendation placeholder
- Planless: `POST /activities/` accepts an optional `start_time`; when omitted the hangout is created in the planning stage and `is_planning` is returned (`start_time IS NULL`). `GET /activities/{id}` also returns `creator_name` and `is_planning`

**Community:** `backend/app/routes/community.py` (prefix `/activities`, all member-only via `require_member`, non-members get 403)
- `GET /activities/{id}/members` — member list + `is_creator` + `member_count`
- `GET /activities/{id}/messages` (`?after=` for incremental polling) / `POST /activities/{id}/messages` — text group chat
- `POST /activities/{id}/polls` — create a poll (creates a `kind='poll'` message); `POST /activities/{id}/polls/{poll_id}/vote` — single-choice toggle (tap current = unvote, tap other = switch) or multi when `allow_multiple`
- `GET/POST /activities/{id}/checklist`, `PATCH/DELETE /activities/{id}/checklist/{item_id}` — shared prep list (delete allowed for author or host)

**Album:** `backend/app/routes/media.py` (prefix `/activities`, member-only)
- `GET /activities/{id}/media` — album list; `POST /activities/{id}/media` — multipart upload (`file` + `media_type` + `caption`), 25 MB cap, extension/content-type validated; `DELETE /activities/{id}/media/{media_id}` — remove (uploader or host)

**Interests:** `backend/app/routes/interests.py` — interests/catalog endpoints (separate router).

**Config:** `backend/.env` contains `DATABASE_URL` and `JWT_SECRET_KEY` (git-ignored). `uvicorn backend.app.main:app` must run from repo root (imports use `backend.app.*`).

**Testing:** `backend/tests/*.py` are standalone scripts using `fastapi.testclient.TestClient` against the real DB; they create unique timestamped users and clean up in `finally`. Run from repo root with `backend\venv\Scripts\python.exe backend\tests\<script>.py`:
- `test_auth.py` (17), `test_my_hangouts.py` (20), `test_discovery.py` (7), `test_community.py` (39) — all pass

## Mobile (`mobile/`)
**Framework:** Expo SDK 57, RN 0.86.3, React 19.2.3, TypeScript, Expo Router (file-based), `expo-constants`, `@react-native-async-storage/async-storage`. `experiments.typedRoutes: true`, `reactCompiler: true`. Path alias `@/*` → `./src/*`.

**API Client:** `mobile/src/lib/api.ts`
- `resolveApiBaseUrl()` derives base URL (priority: `Constants.expoConfig?.hostUri` host+`:8000`, `EXPO_PUBLIC_API_URL`, Android emulator `http://10.0.2.2:8000`, fallback `http://localhost:8000`)
- `TOKEN_STORAGE_KEY="hangout_access_token"`
- `getToken/setToken/clearToken()` — `expo-secure-store` on native, `AsyncStorage` fallback on web
- `setUnauthorizedHandler()` — global callback invoked when an authenticated request returns 401
- `ApiError` class
- `apiFetch<T>(path, options)` attaches Bearer if token present (or `options.auth=false`), sets JSON headers, throws `ApiError` with parsed `detail` on non-2xx

**Auth state:** `mobile/src/lib/auth-context.tsx`
- `AuthProvider` wraps the app (`src/app/_layout.tsx`); exposes `token`, `user`, `initializing`, `signIn`, `signUp`, `signOut`, `refreshUser`, `updateProfile`, `changePassword`
- Restores persisted session on cold start via `GET /auth/me`; registers the global 401 handler to sign out on expired sessions
- Hook: `useAuth()`

**Reusable auth UI:** `mobile/src/components/auth-form.tsx` — login/register card used by Home (overlay) and Profile (signed-out state)

**Community components** (`mobile/src/components/hangout/`) — shared types in `mobile/src/lib/hangout-types.ts`:
- `chat-panel.tsx` — group chat with 4s polling (incremental `?after=`), text messages, and an IG-style poll composer + tappable single-choice poll cards
- `album-panel.tsx` — shared album grid; pick/upload photos & videos via `expo-image-picker` (`mediaTypes: ["images","videos"]`), video tiles open via `Linking`, delete your own
- `checklist-panel.tsx` — prep list with add/toggle/delete (author or host can delete)
- `info-panel.tsx` — hero, details, planning badge, hosted-by, members list, and join CTA for guests

**Media helpers** (`mobile/src/lib/api.ts`): `resolveMediaUrl(path)` builds an absolute URL for a `/media/...` path; `uploadActivityMedia(activityId, {uri,name,type}, mediaType, caption?)` does the multipart upload with a bearer token (kept out of `apiFetch`, which is JSON-only).

**Reusable date/time UI:** `mobile/src/components/date-time-field.tsx` — native calendar+clock picker (`@react-native-community/datetimepicker`); Android shows date then time dialogs, iOS shows an inline modal, web falls back to text. Exports `formatDateTime()`.

**Navigation:** `mobile/src/app/_layout.tsx` sets up tabs via `app-tabs` (NativeTabs). Tab routes: `(home)/index` (Home), `explore`, `my-hangouts`, `profile`.

**Screens:**
- `index.tsx` (Home/Swipes): uses `/activities/nearby` (no auth by default), auth modal (login/register), expresses interest with Bearer token (shared client)
- `my-hangouts.tsx`: real My Hangouts screen consuming `GET /activities/me`. Sections by contract: Created by Me (with pending_count badges), Joined Hangouts, Requests to Review (incoming_requests; Accept/Decline call `/activities/{activity_id}/interests/{user_id}/{accept|reject}`), Pending Requests (outgoing), Past Hangouts. Pull-to-refresh, focus refresh, empty/error/sign-in states. White theme (`#F7F6F3` bg)
- `create.tsx`: create activity via `POST /activities/` with Bearer token; start time chosen with the shared `DateTimeField` picker; on success navigates to My Hangouts. **Planless mode** toggle makes time/location/type optional and omits `start_time`
- `activity/[id].tsx`: fetch activity (public), detect membership via `GET /activities/{id}/members`. Members get a **Chat / Album / Checklist / Info** tab bar; guests get an info + "interested in joining" view. White theme
- `profile.tsx`: **Account management** — shows name/email + avatar initial, edits name/bio (`PATCH /auth/me`), changes password (`POST /auth/change-password`), and **Sign Out**; when signed out it renders the shared `AuthForm`
- `explore.tsx`: existing UI, still uses hardcoded `SAMPLE_PLANS` (not yet wired to the API)

**Navigation tabs** (`mobile/src/components/app-tabs.tsx`): Home (`index`), Explore, Create, My Hangouts, Profile. Tab icons live in `mobile/assets/images/tabIcons/` (`home`, `explore`, `profile`).

## Contracts (key)
- `GET /activities/me` returns shape: `created[]`, `joined[]`, `incoming_requests[]` (has `user_id`, `user_name`), `pending_requests[]`, `past[]` (has `role`)
- `POST /activities/{id}/interest` returns 200 on success, 400 on invalid (self/duplicate/accepted-without-membership edge handled)
- `POST /activities/{id}/interests/{uid}/{action}`: accept/reject by creator

## Data Model Notes
- `activities.start_time` is `timestamp without time zone` (stores UTC) and **nullable** (planless hangouts). Mobile sends ISO via `toISOString()`. Backend comparisons use `(NOW() AT TIME ZONE 'UTC')`; `is_planning = start_time IS NULL`
- `activity_interests` PK `(activity_id, user_id)`, `status` in {pending,accepted,rejected}
- `activity_members` PK `(activity_id, user_id)` (membership)
- PostGIS `geography(Point,4326)` for location
- Community tables (all FK `ON DELETE CASCADE`): `activity_messages` (`kind` text/poll), `activity_polls` → `activity_poll_options` → `activity_poll_votes` (PK `(option_id, user_id)`), `activity_media`, `activity_checklist_items`
- Realtime is polling-based (no WebSocket): the chat panel refreshes every 4s while mounted

## Locations (GPS + map picking)
- deps: `expo-location`, `react-native-maps` (both in Expo Go SDK 57; no API key needed in Expo Go)
- `mobile/src/lib/geo.ts`: permission/getCurrentCoords/reverseGeocodeName/formatCoords/distanceKm/searchPlaces
- `mobile/src/lib/location-context.tsx`: `LocationProvider` + `useViewerLocation()`; persists the viewer's browsing location in AsyncStorage (`hangout.viewerLocation`)
- `mobile/src/components/map-picker.tsx` (fallback, no maps) and `map-picker.native.tsx` (react-native-maps; iOS/Android). Metro picks `.native` on device; the base file keeps TypeScript + web working. Shared props live in `map-picker.types.ts`
- Home requires a viewer location before showing the feed; Create picks a hangout location on the map and sends `latitude`/`longitude` so it is finalized
- Place search (Rapido-style): `searchPlaces(query, near)` in `geo.ts` calls the free OpenStreetMap Photon service (`https://photon.komoot.io`) and returns `PlaceSuggestion[]` (name, address, coords, distance), sorted closest-first. Results are confined to a ~60 km bounding box around `near` (falling back to worldwide if empty) so local places win over same-named places abroad. The picker debounces typing and shows a tappable suggestion list; tapping drops the pin. No API key; swap the provider (e.g. Google Places) inside `searchPlaces` without touching the UI

## Discovery / Nearby Feed
- `GET /activities/nearby?latitude&longitude&radius_km&activity_type` returns activities within the radius **plus** any activity without a finalized location (`distance_km: null`), ordered `distance ASC NULLS LAST, start_time ASC`
- Rationale: the Create screen only captures a location *name* (no coordinates), so new hangouts have `location_finalized = FALSE`; including them keeps them discoverable on Home
- Home (`index.tsx`) is the discovery feed; Explore (`explore.tsx`) still uses hardcoded `SAMPLE_PLANS`

## Quality Gates
- Backend tests (run from repo root): `test_auth.py` 17/17, `test_my_hangouts.py` 20/20, `test_discovery.py` 7/7, `test_community.py` 39/39
- Mobile: `& mobile\node_modules\.bin\tsc.cmd --noEmit --project mobile\tsconfig.json` → 0 errors
- Secrets: never committed; `.env` and `backend/uploads/` git-ignored

## Dev Workflow
- Start backend from repo root: `uvicorn backend.app.main:app --reload` (port 8000)
- Mobile: `cd mobile && npx expo start` (use Expo Go on device; API auto-detects hostUri)
- Git: commits at milestones (baseline 2cbcbc4, Phase 1 2a96b0f)
