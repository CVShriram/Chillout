# Hangout deployment guide

This app has two deployables:

1. **API** — FastAPI + PostgreSQL/PostGIS (repo root, `backend/`).
2. **Mobile app** — Expo SDK 58 app built with EAS (`mobile/`).

Native builds need HTTPS for the API. Expo Go works on the same Wi-Fi for local
testing, but a deployed build should point at the public API URL.

---

## 1. Deploy the API

### Database

Provision PostgreSQL with the PostGIS extension available. Create a database,
then apply the baseline schema and all migrations from the repo root:

```powershell
$env:DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/hangout?sslmode=require"
psql $env:DATABASE_URL -f backend/schema.sql
backend\venv\Scripts\python.exe backend/migrate.py
```

`schema.sql` is the baseline dump; `migrate.py` applies `001_activity_community.sql`,
`002_communities.sql`, and `003_account_recovery_and_push.sql`.

### Environment

Copy `backend/.env.example` to `backend/.env` locally, or set the same values in
your host's dashboard. **Never commit `.env`.**

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Include `sslmode=require` for hosted Postgres. |
| `APP_ENV` | Yes in prod | Set to `production`. Any other value uses development defaults. |
| `JWT_SECRET_KEY` | Yes in prod | Random secret, at least 32 characters. Generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Changing it signs out all users. |
| `ALLOWED_ORIGINS` | Yes in prod | Comma-separated browser origins. Use `*` only if the API is called exclusively by native apps. |
| `SMTP_HOST`, `SMTP_FROM` | For recovery | Without these, password-reset email cannot be delivered. Dev builds may expose `dev_code`; production never does. |
| `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_USE_SSL` | Optional | SMTP provider settings. |
| `EXPO_PUSH_ACCESS_TOKEN` | Optional | Raises the Expo Push Service rate limit. |

Production fails fast at startup if `APP_ENV=production` and either
`JWT_SECRET_KEY` or `ALLOWED_ORIGINS` is missing/unsafe.

### Run

From the repo root:

```powershell
uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
```

Platforms that support a `Procfile` can use `backend/Procfile`. Health check:
`GET /health`. Database check: `GET /db-test`.

Uploaded album images/videos are written to `backend/uploads/` and served at
`/media`. On ephemeral hosts, mount persistent storage there or replace the
local storage layer with object storage before relying on albums long-term.

---

## 2. Deploy the mobile app

### App identity

`mobile/app.json` uses:

- iOS bundle ID: `com.hangout.app`
- Android package: `com.hangout.app`
- URL scheme: `hangout`

Change these before the first store submission if you need different identifiers.
They cannot be changed after a store listing is created without creating a new app.

### API URL

For local Expo Go, leave `EXPO_PUBLIC_API_URL` unset; `mobile/src/lib/api.ts`
derives the LAN address automatically. For EAS builds, create an environment
variable in the Expo dashboard (or with `eas env:create`) named
`EXPO_PUBLIC_API_URL` for the production environment:

```text
EXPO_PUBLIC_API_URL=https://your-api.example.com
```

`EXPO_PUBLIC_*` values are embedded in the app bundle and are visible to users;
only put public configuration there.

### Build and submit

```powershell
cd mobile
npm install
npx expo-doctor
npx tsc --noEmit

npm install -g eas-cli
eas login
eas build:configure          # first time only; links the Expo project
eas credentials              # configure APNs + Android upload keys
eas build --platform ios --profile production
eas build --platform android --profile production

eas submit --platform ios --profile production
eas submit --platform android --profile production
```

`mobile/eas.json` defines `development`, `preview`, and `production` profiles.
Use `preview` for TestFlight/internal testing before submitting.

### Push notifications

Push token registration is automatic after sign-in. To receive remote pushes:

- Link the EAS project so the app config gets an `extra.eas.projectId`, or set
  `EXPO_PUBLIC_EXPO_PROJECT_ID` for local testing.
- Configure APNs credentials with `eas credentials` for iOS.
- Configure FCM / Google Services credentials for Android.
- Send from Expo Push Service (`EXPO_PUSH_ACCESS_TOKEN` is optional).

Remote push is unavailable in **Android Expo Go** (SDK 53+); use a development
build or a production build. Local notifications and notification taps work in
iOS Expo Go. Push delivery is best-effort and never blocks chat or poll writes.
Notification taps deep link to `/activity/{id}`.

---

## 3. Launch checklist

- [ ] Migrations applied; `/health` and `/db-test` return OK.
- [ ] `APP_ENV=production`, unique `JWT_SECRET_KEY`, explicit `ALLOWED_ORIGINS`.
- [ ] HTTPS API URL set in the EAS environment and reachable from a phone.
- [ ] SMTP configured if password recovery is required.
- [ ] EAS project linked; iOS/Android signing credentials configured.
- [ ] Preview build installed and tested: sign-in, create hangout, chat, poll,
      album video playback, community management, password reset, notification tap.
- [ ] Production build submitted and store metadata/privacy answers prepared.

TestFlight/App Store and Play Store submission still require your Apple Developer
and Google Play accounts plus store listings; those credentials cannot be
generated in the repository.
