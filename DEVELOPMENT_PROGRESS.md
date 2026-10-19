# Hangout App - Development Progress

**Commit:** 2a96b0f  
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

## Next Steps
- My Hangouts: member management (view/remove members, cancel hangout)
- Explore screen: replace hardcoded `SAMPLE_PLANS` with real API data
- Real-device GPS instead of fixed coordinates
- Optional: forgot-password / OTP email verification (schema columns already exist)
- Verify on real device if desired (not possible in current environment)

## Known Notes
- Backend must run from repo root: `uvicorn backend.app.main:app`
- Endpoint is `GET /activities/me` (not `/activities/my`)
- Tests create temporary users and clean up afterwards
