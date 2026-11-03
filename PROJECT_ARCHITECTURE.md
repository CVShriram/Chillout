# Hangout App - Project Architecture

## High-level Overview
Hangout is a two-part app:
- **Backend** (FastAPI, PostgreSQL 18 + PostGIS) exposes auth, activities + membership, in-hangout community features (chat, polls, shared album, checklist) and communities (groups with announcement feeds + events)
- **Mobile** (Expo React Native SDK 58, Expo Router, TypeScript) is the user-facing app

Repo root: `C:\Users\DELL\Desktop\hangout-app`

## Backend (`backend/`)
**Entrypoint:** `backend/app/main.py` creates the FastAPI app, registers routers (`auth`, `interests`, `activities`, `community`, `communities`, `media`), adds `CORSMiddleware` (allow all origins for dev), and mounts `/media` as `StaticFiles` serving `backend/uploads`.

**Database:** `backend/app/database.py` loads `.env` from `backend/.env` via `load_dotenv(backend/.env)` and returns `psycopg2` connections to `DATABASE_URL`. Schema dump lives in `backend/schema.sql` (PostGIS extension + `users`, `interests`, `user_interests`, `activities`, `activity_members`, `activity_interests`, the in-hangout community tables, and the communities tables).

**Migrations:** `backend/migrate.py` applies every `backend/migrations/*.sql` once, tracking applied files in `schema_migrations`. Run from repo root: `backend\venv\Scripts\python.exe backend\migrate.py`.
- `001_activity_community.sql` — chat/polls/album/checklist tables; makes `activities.start_time` nullable (planless hangouts)
- `002_communities.sql` — `communities`, `community_members`, `community_posts`, `community_post_images`

**Storage:** `backend/app/storage.py` defines `MEDIA_ROOT = backend/uploads` (git-ignored). Album files live in `backend/uploads/{activity_id}/` and are served at `/media/{activity_id}/{filename}`; community post images live under `backend/uploads/community-{id}/`.

**Auth:** `backend/app/routes/auth.py` (prefix `/auth`)
- Passwords: `pwdlib.PasswordHash.recommended()` (Argon2id/secure)
- JWT: HS256 via `PyJWT`, `SECRET_KEY` from `JWT_SECRET_KEY` env (dev fallback), expires 60 min
- `get_current_user()` uses `HTTPBearer` and returns `user_id` (int); `get_optional_user()` returns `None` instead of 401 when no token, so public reads can personalise `is_member`/`is_admin`
- Endpoints: `POST /register`, `POST /login`, `GET /me`, `PATCH /me` (name/bio), `POST /change-password`

**Activities:** `backend/app/routes/activities.py` (prefix `/activities`)
- `POST /activities/` — create; creator auto-joins. Optional pre-finalized location; optional `start_time` (omitted = planless, `activity_type` defaults to `Hangout`)
- `GET /activities/` — all activities, optional `activity_type` filter (comma-separated, case-insensitive)
- `GET /activities/nearby` — PostGIS `ST_DWithin` + distance ordering; also includes activities with no finalized location (`distance_km: null`)
- `GET /activities/me` — My Hangouts: `created`, `joined`, `incoming_requests`, `pending_requests`, `past`; planless hangouts stay in created/joined
- `GET /activities/{id}` — details incl. `creator_name` and `is_planning`
- `POST /activities/{id}/interest`, `GET /activities/{id}/interests`, `POST /activities/{id}/interests/{uid}/{accept|reject}`
- `POST /activities/{id}/join`, `DELETE /activities/{id}/leave`
- `PATCH /activities/{id}/location` — host finalizes/updates the map location
- `PATCH /activities/{id}/schedule` — host sets or changes `start_time` (must be in the future); turns a planless hangout into a scheduled one
- `DELETE /activities/{id}` — host cancels the hangout; cascades to members/chat/polls/album/checklist and removes album files best-effort
- `GET /activities/{id}/recommended-users` — recommendation placeholder

**In-hangout community:** `backend/app/routes/community.py` (prefix `/activities`, member-only via `require_member`, non-members 403)
- `GET /activities/{id}/members` — members + `is_creator` + `member_count`
- `DELETE /activities/{id}/members/{member_id}` — host-only remove member (host cannot remove themselves)
- `GET/POST /activities/{id}/messages` (`?after=` for incremental polling)
- `POST /activities/{id}/polls`, `POST /activities/{id}/polls/{poll_id}/vote`
- `GET/POST /activities/{id}/checklist`, `PATCH/DELETE /activities/{id}/checklist/{item_id}`

**Album:** `backend/app/routes/media.py` (prefix `/activities`, member-only)
- `GET /activities/{id}/media`, `POST /activities/{id}/media` (multipart, 25 MB cap), `DELETE /activities/{id}/media/{media_id}` (uploader or host)

**Communities:** `backend/app/routes/communities.py` (prefix `/communities`)
- Public to read (optional auth personalises `is_member`/`is_admin`), join to interact
- `GET /communities` (`?q=`, `?mine=true`), `POST /communities`, `GET /communities/{id}`
- `POST /{id}/join`, `DELETE /{id}/leave` (owner cannot leave), `GET /{id}/members`
- `POST/DELETE /{id}/admins/{member_id}` — promote/demote (owner cannot be demoted)
- `GET /{id}/feed` (public), `POST /{id}/posts` (admin-only multipart; update or event; ≤6 images, 25 MB each), `DELETE /{id}/posts/{post_id}` (admin or author)
- `POST/DELETE /{id}/posts/{post_id}/register` — event RSVP (members only, capacity-checked, idempotent)
- Creating an `event` post also creates an `activities` row (creator auto-joined) and links it; deleting the event post deletes the linked hangout

**Config:** `backend/.env` contains `DATABASE_URL` and `JWT_SECRET_KEY` (git-ignored). `uvicorn backend.app.main:app` must run from repo root (imports use `backend.app.*`).

**Testing:** `backend/tests/*.py` are standalone scripts using `fastapi.testclient.TestClient` against the real DB; they create unique timestamped users and clean up in `finally`. Run from repo root with `backend\venv\Scripts\python.exe backend\tests\<script>.py`:
- `test_auth.py` (17), `test_my_hangouts.py` (20), `test_planning.py` (15), `test_discovery.py` (10), `test_community.py` (39), `test_member_management.py` (14), `test_communities.py` (46) — 161 total, all pass

## Mobile (`mobile/`)
**Framework:** Expo SDK 58, RN 0.88, React 19.3.0, TypeScript, Expo Router (file-based, `experiments.typedRoutes: true`), `expo-constants`, `expo-secure-store`, `@react-native-async-storage/async-storage`. Path alias `@/*` → `./src/*`.

**API client:** `mobile/src/lib/api.ts`
- `resolveApiBaseUrl()` derives the base URL (priority: `Constants.expoConfig?.hostUri` host + `:8000`, `EXPO_PUBLIC_API_URL`, Android emulator `http://10.0.2.2:8000`, `http://localhost:8000`)
- `getToken/setToken/clearToken()` — `expo-secure-store` on native, `AsyncStorage` on web
- `setUnauthorizedHandler()` — global sign-out on 401
- `apiFetch<T>(path, options)` attaches Bearer + JSON, throws `ApiError`
- Multipart helpers: `uploadActivityMedia()` and `createCommunityPost()` use a shared `sendFormData()` built on `XMLHttpRequest` (Expo's WinterCG `fetch` can't serialise RN `{ uri, name, type }` file parts); `resolveMediaUrl()` builds absolute `/media/...` URLs

**Dates:** `mobile/src/lib/date.ts` exports `parseServerDate()`. The API stores/serialises `timestamp without time zone` values as UTC **without a `Z`**; this helper appends `Z` before parsing so displayed times aren't shifted by the device's UTC offset. Use it for every datetime string coming from the API.

**Auth state:** `mobile/src/lib/auth-context.tsx` — `AuthProvider` wraps the app; exposes `token`, `user`, `initializing`, `signIn`, `signUp`, `signOut`, `refreshUser`, `updateProfile`, `changePassword`; restores the session on cold start and signs out on 401.

**Locations:** `LocationProvider` / `useViewerLocation()` (`mobile/src/lib/location-context.tsx`) persists the viewer's browsing location. `mobile/src/lib/geo.ts` has permission/current-position helpers, reverse geocoding, `searchPlaces()` (free OSM Photon, ~60 km bounding box, closest-first) and distance helpers. `map-picker.native.tsx` (react-native-maps) + `map-picker.tsx` (web fallback).

**Navigation:** `mobile/src/app/_layout.tsx` wraps the app in `AuthProvider` + `LocationProvider` and renders a root `Stack`:
- `(tabs)` route group → `components/app-tabs.tsx` (native `NativeTabs`) / `app-tabs.web.tsx`
- `activity/[id]`, `community/[id]`, `community/new`

Tabs: Home (`(tabs)/index`), Explore (`(tabs)/explore`), Communities (`(tabs)/communities`), Create (`(tabs)/create`), My Hangouts (`(tabs)/my-hangouts`), Profile (`(tabs)/profile`).

**Screens:**
- `(tabs)/index.tsx` — Home discovery feed (vertical scrolling cards). Requires a viewer location; queries `/activities/nearby` (25 km) and lets users express interest or open details. Poll/refresh/empty/sign-in states.
- `(tabs)/explore.tsx` — live discovery: `/activities/nearby` (50 km) with `LocationProvider`, falling back to `GET /activities/`; category chips map to real `activity_type`, free-text search, distance/stage display.
- `(tabs)/create.tsx` — create via `POST /activities/`; map-picked location; shared `DateTimeField`; **planless** toggle omits `start_time`.
- `(tabs)/my-hangouts.tsx` — consumes `GET /activities/me`; created/joined/review incoming/pending/past sections, accept/reject actions, pull-to-refresh.
- `(tabs)/profile.tsx` — account view/edit, change password, sign out; signed-out state uses the shared `AuthForm`.
- `(tabs)/communities.tsx` — public community feed with search, member/admin badges, create button.
- `community/new.tsx` — create a community (name, city, description).
- `community/[id].tsx` — community detail: join/leave, admin composer (update or event, up to 6 images), feed of updates + events, event RSVP toggle, optional external RSVP link, "Open hangout" link into the linked activity, delete own/admin posts.
- `activity/[id].tsx` — fetch activity (public) + membership; members get **Chat / Album / Checklist / Info**, guests get info + join. Host controls in Info: set/change date & time (works for planless hangouts), remove members, cancel hangout. Non-host members can leave the hangout.

**Hangout components** (`mobile/src/components/hangout/`), shared types in `mobile/src/lib/hangout-types.ts`:
- `chat-panel.tsx` — 4s polling (`?after=`), text messages, IG-style poll composer + tappable poll cards
- `album-panel.tsx` — shared album grid, photo/video upload via `expo-image-picker`, delete your own (videos open via `Linking`)
- `checklist-panel.tsx` — prep list add/toggle/delete (author or host can delete)
- `info-panel.tsx` — hero, details, planning badge, host, members, host controls (schedule/remove/cancel), leave action, guest join CTA

**Reusable UI:** `date-time-field.tsx` (native date+time picker: Android dialogs, iOS modal, web text fallback; exports `formatDateTime()`); `auth-form.tsx`.

## Contracts (key)
- `GET /activities/me` returns `created[]`, `joined[]`, `incoming_requests[]` (with `user_id`, `user_name`), `pending_requests[]`, `past[]` (with `role`)
- `PATCH /activities/{id}/schedule` body `{ "start_time": ISO }` → 200 with `{ activity: { id, start_time, is_planning: false } }`; 403 non-host, 400 past time, 404 missing
- `DELETE /activities/{id}` host-only cancel; `DELETE /activities/{id}/members/{member_id}` host-only remove
- `POST /activities/{id}/interest` → 200; duplicates/self-interest 400

## Data Model Notes
- `activities.start_time` is `timestamp without time zone` (stores UTC) and **nullable** (planless). Mobile sends ISO (`toISOString()`); backend comparisons use `(NOW() AT TIME ZONE 'UTC')`; `is_planning = start_time IS NULL`. Mobile parses API datetimes with `parseServerDate()`.
- `activity_interests` PK `(activity_id, user_id)`, `status` in {pending, accepted, rejected}
- `activity_members` PK `(activity_id, user_id)`
- PostGIS `geography(Point,4326)` for location
- In-hangout community tables (FK `ON DELETE CASCADE`): `activity_messages` (`kind` text/poll), `activity_polls` → `activity_poll_options` → `activity_poll_votes` (PK `(option_id, user_id)`), `activity_media`, `activity_checklist_items`
- Communities: `communities` (`created_by`), `community_members` (`role` admin/member), `community_posts` (`kind` update/event, optional linked `activity_id`, `start_time`, `location_name`, `external_url`), `community_post_images`
- Realtime is polling-based (no WebSocket): chat refreshes every 4s while mounted

## Discovery / Nearby Feed
- `GET /activities/nearby?latitude&longitude&radius_km&activity_type` returns activities within the radius **plus** any activity without a finalized location (`distance_km: null`), ordered `distance ASC NULLS LAST, start_time ASC`
- Home is the nearby feed; Explore uses nearby (50 km) and falls back to all activities

## Quality Gates
- Backend (run from repo root): `test_auth.py` 17, `test_my_hangouts.py` 20, `test_planning.py` 15, `test_discovery.py` 10, `test_community.py` 39, `test_member_management.py` 14, `test_communities.py` 46 — **161 passing**
- Mobile: `npx tsc --noEmit --project mobile/tsconfig.json` → 0 errors
- Secrets: never committed; `.env` and `backend/uploads/` git-ignored

## Dev Workflow
- Start backend from repo root: `uvicorn backend.app.main:app --reload` (port 8000)
- Mobile: `cd mobile && npx expo start` (Expo Go; API auto-detects hostUri)
- Git: commits at milestones
