# Hangout deployment guide

This app has two deployables:

1. **API** — FastAPI + PostgreSQL/PostGIS, deployed to **Render** with a **Supabase** database.
2. **Mobile app** — Expo SDK 58 app built with **EAS**.

The no-store release path is:

- **Android:** EAS builds a direct-install **APK**; we share the download link in Instagram ads.
- **iPhone:** EAS builds an **iOS production** app and uploads it to **TestFlight**; we share the TestFlight link.

iPhone cannot be installed from a plain download link like an APK. TestFlight is
the fastest no-App-Store path, but it needs an Apple Developer account and has
tester limits.

---

## What is already prepared in the repo

- `render.yaml` — Render Blueprint for the API (including migrations on deploy).
- `backend/bootstrap_database.py` — one-command fresh-database setup for Supabase.
- `mobile/eas.json` — build profiles, including an `apk` profile for direct Android installs.
- `backend/.env.example`, `mobile/.env.example` — environment templates.
- `backend/Procfile` — generic host fallback.

Validation before deployment: 219 backend tests pass, TypeScript 0 errors,
Expo doctor 20/20, iOS + web exports succeed.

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
   `003_account_recovery_and_push.sql`.

---

## 2. Render API (one-time, needs your login)

There is currently **no Git remote** in this repo. Render and EAS need the code
in GitHub first.

1. Create a new GitHub repository (can be private) and copy its URL.
2. From the repo root:
   ```powershell
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git push -u origin master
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
- `ALLOWED_ORIGINS=*` is safe here because the clients are native apps; browsers
  are not the intended client.
- Uploaded album images/videos go to `backend/uploads/` on Render's local disk.
  That works for testing but is not durable across deploys. Move to object storage
  before relying on albums long-term.
- To enable real password-reset emails later, add `SMTP_HOST`, `SMTP_PORT`,
  `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` (and optionally
  `SMTP_USE_SSL=true` for port 465) in the Render service's Environment tab.

---

## 3. Point the mobile app at the live API

```powershell
cd mobile
npm install -g eas-cli
eas login
eas build:configure          # first time only; links the Expo project
eas env:set --name EXPO_PUBLIC_API_URL --value https://YOUR_SERVICE.onrender.com --environment production --visibility plaintext
eas env:set --name EXPO_PUBLIC_API_URL --value https://YOUR_SERVICE.onrender.com --environment preview --visibility plaintext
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

## 5. iPhone TestFlight (needs Apple Developer account)

1. Enroll in the Apple Developer Program ($99/year) and sign in to <https://appstoreconnect.apple.com>.
2. Configure credentials:
   ```powershell
   cd mobile
   eas credentials              # generate/upload APNs key and distribution cert
   ```
3. Build and upload:
   ```powershell
   eas build --platform ios --profile production
   eas submit --platform ios --profile production
   ```
   In App Store Connect, add the app (bundle ID `com.hangout.app`) if EAS asks
   for it, then wait for processing (often 10–30 minutes).
4. In TestFlight, add internal testers (or enable external testing and submit
   for Beta App Review), then copy the public TestFlight link for your ads.

If you do not have an Apple Developer account yet, Android APK is the only
immediate no-store distribution path for iPhone users too — but iphones cannot
install the APK.

---

## 6. Push notifications and password recovery

- Push tokens register automatically after sign-in once the EAS project is linked.
- Configure APNs (iOS) and FCM/Android credentials with `eas credentials`.
- Remote push does **not** work in Android Expo Go (SDK 53+); APK/TestFlight builds do.
- Notification taps deep link to `/activity/{activityId}`.
- Password recovery needs SMTP configured on Render. Without SMTP, production
  never leaks the OTP; the `dev_code` response exists only in local development.
- Optional: set `EXPO_PUSH_ACCESS_TOKEN` in Render for higher Expo Push rate limits.

---

## 7. Launch checklist

- [ ] GitHub repo created and `render.yaml` deployed; `/health` and `/db-test` OK.
- [ ] `EXPO_PUBLIC_API_URL` set in EAS for production and preview.
- [ ] Android `apk` build installed and tested on a real phone.
- [ ] iOS production build uploaded to TestFlight; tester link works.
- [ ] SMTP configured if password recovery is required.
- [ ] APNs/FCM credentials configured for push notifications.
- [ ] Ad link points to the APK (Android) and TestFlight (iPhone).
- [ ] Smoke test: sign-up, create hangout, chat, poll, album video, community
      management, password reset, notification tap.

Store submission (Google Play / App Store) is a separate later step and needs
store listings, privacy answers, screenshots, and review.
