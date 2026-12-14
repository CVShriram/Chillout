# Chillout deployment guide

This app has two deployables:

1. **API** — FastAPI + PostgreSQL/PostGIS, deployed to **Render** with a **Supabase** database.
2. **Mobile app** — Expo SDK 58 app built with **EAS**.

The no-store release path is:

- **Android:** EAS builds a direct-install **APK**; we share the download link in Instagram ads.
- **iPhone:** the **same Expo app compiles to a website**; we share an HTTPS link, and users can tap **Share → Add to Home Screen** for a full-screen app-like icon.

This avoids Apple Developer, TestFlight, and App Store review entirely. The
website needs HTTPS (Render provides it) for camera, photos, and location.

Live services for this deployment:

| Service | URL |
| --- | --- |
| API | `https://hangout-api-u8wh.onrender.com` |
| Website / PWA | `https://hangout-web-jvnn.onrender.com` |

Both are on Render's free plan, so the first request after inactivity can take
~30–60 seconds while the instance wakes up.

---

## What is already prepared in the repo

- `render.yaml` — Render Blueprint for the API (including migrations on deploy).
- `backend/bootstrap_database.py` — one-command fresh-database setup for Supabase.
- `mobile/eas.json` — build profiles, including an `apk` profile for direct Android installs.
- `mobile/public/manifest.json`, `mobile/public/icon.png`, `mobile/src/app/+html.tsx` — installable web/PWA shell for iPhone.
- `backend/.env.example`, `mobile/.env.example` — environment templates.
- `backend/Procfile` — generic host fallback.

Validation before deployment: 274 backend checks across 13 test files pass,
TypeScript 0 errors, Expo doctor 20/20, iOS + web exports succeed. See
`TEST_REPORT.md` for the exact commands and results.

---

## 1. Supabase database (one-time, needs your login)

1. Sign up / log in at <https://supabase.com> and create a new project.
2. In **SQL Editor**, run:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;
   ```
   (`backend/bootstrap_database.py` also tries this, but doing it here avoids
   permission surprises.)
3. In **Project Settings → Database → Connection string**, copy the connection
   string that uses the pooler and includes `sslmode=require`. It looks like:
   ```text
   postgresql://postgres.PROJECT:PASSWORD@aws-0-REGION.pooler.supabase.com:6543/postgres?sslmode=require
   ```
4. On your computer, from the repo root, bootstrap the database:

   ```powershell
   $env:DATABASE_URL="postgresql://postgres.PROJECT:PASSWORD@aws-0-REGION.pooler.supabase.com:6543/postgres?sslmode=require"
   backend\venv\Scripts\python.exe backend\bootstrap_database.py
   ```

   This applies `backend/schema.sql` (cleaned for hosted Postgres) and then all
   migrations: `001_activity_community.sql`, `002_communities.sql`,
   `003_account_recovery_and_push.sql`, `004_safety_and_trust.sql`.

---

## 2. Render API (one-time, needs your login)

The code is already pushed to `https://github.com/CVShriram/Chillout.git` on
the `main` branch. To deploy a copy elsewhere:

1. Create a new GitHub repository (can be private) and copy its URL.
2. From the repo root:
   ```powershell
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git push -u origin main
   ```
3. Log in to <https://render.com> → **New → Blueprint**.
4. Connect the GitHub repo and select `render.yaml` at the repo root.
5. When Render prompts for `DATABASE_URL`, paste the same Supabase connection
   string from step 1.
   - `JWT_SECRET_KEY` is generated automatically by Render.
   - `APP_ENV=production`, `ALLOWED_ORIGINS=*`, and `PYTHON_VERSION=3.12.9` are already set.
6. Click **Apply**. Render installs `backend/requirements.txt`, runs
   `python backend/migrate.py`, and starts uvicorn.
7. Confirm the API is live:
   ```text
   https://YOUR_SERVICE.onrender.com/health
   https://YOUR_SERVICE.onrender.com/db-test
   ```

Notes:

- The Render **Free** plan sleeps after inactivity, so the first request after a
  quiet period can take ~30–60 seconds. Upgrade to Starter if that is annoying for users.
- `ALLOWED_ORIGINS=*` is safe here because the API uses Bearer tokens, not
  cookies; the website also calls it from a different origin.
- `ALLOWED_EMAIL_DOMAINS=gmail.com,googlemail.com` is set in `render.yaml`. New
  accounts must use a real Gmail/Googlemail inbox so the six-digit code proves
  ownership. Local tests override this to `example.com`.
- Uploaded album images/videos go to `backend/uploads/` on Render's local disk.
  That works for testing but is not durable across deploys. Move to object storage
  before relying on albums long-term.
- To deliver real password-reset **and passwordless sign-in codes**, add
  `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` (and
  optionally `SMTP_USE_SSL=true` for port 465) in the Render API service's
  Environment tab, then redeploy. Without these, production never leaks codes;
  the `dev_code` response exists only in local development.
- `004_safety_and_trust.sql` adds the 18+/terms fields, email verification,
  account status, reports, and the NULL-safe duplicate-report index. Render runs
  it automatically on deploy via `python backend/migrate.py`.

---

## 3. Point the mobile app at the live API

```powershell
cd mobile
npm install -g eas-cli
eas login
eas build:configure          # first time only; links the Expo project
eas env:set --name EXPO_PUBLIC_API_URL --value https://hangout-api-u8wh.onrender.com --environment production --visibility plaintext
eas env:set --name EXPO_PUBLIC_API_URL --value https://hangout-api-u8wh.onrender.com --environment preview --visibility plaintext
```

`EXPO_PUBLIC_*` values are embedded in the app bundle and visible to users; only
public configuration belongs there. Local Expo Go still auto-detects your LAN
address when this is unset.

---

## 4. Android direct APK link (no store)

The `apk` profile is already in `mobile/eas.json`.

```powershell
cd mobile
npx expo-doctor
npx tsc --noEmit
eas build --platform android --profile apk
```

When the build finishes, EAS prints a build URL. Open it and download/copy the
**.apk** URL. That is the link to put in your Instagram ads or bio.

User experience:

1. User opens the link on an Android phone.
2. Android warns about "install from unknown sources"; user allows it once.
3. App installs directly. No Play Store needed.

Tips:

- Use a short link/redirect (your domain, Linktree, or a GitHub Release asset)
  so you can change the APK URL later without editing the ad.
- Keep every new APK link; EAS build pages keep previous binaries.
- Test on a real Android phone before running ads.

---

## 5. iPhone website / PWA (no Apple account needed)

`render.yaml` already includes a static site service named `hangout-web`. It
builds the Expo web export and publishes it over HTTPS.

1. `render.yaml` bakes the API URL into the web bundle at build time:
   ```text
   https://hangout-api-u8wh.onrender.com
   ```
   The API service and the website are deployed together from `render.yaml`; a
   push to `main` rebuilds the website with the current value.
2. Open the live website:
   ```text
   https://hangout-web-jvnn.onrender.com
   ```
3. On iPhone, open that link in Safari, tap **Share**, then **Add to Home Screen**.
   Chillout opens full-screen with its own icon, just like an app.

What is included:

- `mobile/public/manifest.json` — PWA name, colors, and icon.
- `mobile/public/icon.png` — Home Screen icon (copied from the app icon).
- `mobile/src/app/+html.tsx` — links the manifest and adds Apple meta tags.

Limitations of the website version:

- **Push notifications do not work on the website** (Expo push is native-only).
  Chat/poll updates still appear via the existing in-app polling.
- Location, camera/photo upload, and video playback work in Safari over HTTPS.
- No offline support (no service worker) — users need an internet connection.

---

## 6. Push notifications and password recovery

- Push tokens register automatically in the **Android APK** once the EAS project is linked.
- Configure FCM/Android credentials with `eas credentials` for Android push.
- Remote push does **not** work in Android Expo Go or in the iPhone website; the Android APK build does.
- Notification taps deep link to `/activity/{activityId}` in the Android app.
- Passwordless email sign-in and password recovery both need SMTP configured on
  Render. In the app, use **Sign in with an email code** on the Home tab: enter
  your email, receive a six-digit code, and you are signed in — new emails
  become accounts automatically. Codes expire in 15 minutes, can be resent once
  per minute, and allow at most five attempts.
- Optional: set `EXPO_PUSH_ACCESS_TOKEN` in Render for higher Expo Push rate limits.

---

## 7. Safety, age gating, and moderation

- New accounts must confirm a date of birth (18+) and accept the Terms, Safety
  Rules, and Community Guidelines before verification. This is **self-declared**,
  not government ID verification.
- New sign-ups are limited to Gmail/Googlemail addresses and verified by a
  six-digit code sent to that inbox. Fake/unowned addresses cannot complete
  sign-in.
- Reports can only be filed against someone you shared a hangout with. Each
  reporter can report a given user only once per hangout. A repeat reporter
  cannot ban someone alone: thresholds count **unique reporters**.
- `user_reports` is visible in full to the reported user at `/reports/mine`, and
  as a reason/count summary at `/reports/user/{id}` only to people who shared a
  hangout with them.
- 3 unique reports suspend an account; 5 ban it. Restricted users keep their
  session so they can read their status and reports, but cannot create hangouts
  or use normal authenticated actions. Push tokens are removed when restricted.
- Hangout creation and location updates reject private premises (homes, flats,
  apartments, hostels, rentals, "my place", etc.). The check is keyword/phrase
  based on the location name, so it is a safety guardrail, not a guarantee.
- The UI shows dating-app-style disclaimers: adults only, meet in public,
  never enter anyone's private home, no background checks, and contact local
  emergency services in an emergency.

---

## 8. Launch checklist

- [ ] GitHub repo created and both Render services deployed; `/health` and `/db-test` OK.
- [ ] `EXPO_PUBLIC_API_URL` set for the web build and in EAS for Android.
- [ ] Android `apk` build installed and tested on a real phone.
- [ ] Website opens over HTTPS on iPhone and "Add to Home Screen" works.
- [ ] SMTP configured on the Render API service for email OTP sign-in/password recovery.
- [ ] FCM credentials configured if Android push notifications are required.
- [ ] Ad link points to the APK (Android) and the website (iPhone).
- [ ] Smoke test: sign-up, create hangout, chat, poll, album video, community
      management, password reset (push taps on Android only).

Google Play / App Store submission is a separate later step and needs store
listings, privacy answers, screenshots, and review. This release does not need it.
