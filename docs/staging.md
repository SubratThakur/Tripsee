# Staging and release builds

CI runs on pushes to main and on pull requests. It checks types, tests, Expo bundle exports, and startup of the API Docker image with PostgreSQL 18.

## Staging API

The iOS staging API uses Render. The [public web beta](cloud-run-beta.md) uses Cloud Run. To recreate iOS staging, deploy the root `render.yaml` as a Blueprint in a personal Render workspace. The staging API receives its database URL from Render. PostgreSQL is restricted to private connections. The API applies migrations on startup and checks database connectivity at `/health`.

The free instance can sleep, and the free database expires after 30 days. Use disposable staging data. Render's free web service blocks Gmail SMTP. To enable live signup and password recovery, set `TRIPSEE_RESEND_API_KEY` and `TRIPSEE_EMAIL_FROM` in the Render service environment. Set `TRIPSEE_OTP_KEY` to a stable 64-character hex secret generated with `openssl rand -hex 32`. Keep the key between deployments. Resend's `onboarding@resend.dev` sender delivers only to the Resend account's email. Use a verified sending domain for other recipients.

## EAS build profiles

Link `apps/mobile` to your personal Expo project before building. Create the following EAS environment variables separately in `preview` and `production`.

- Set `EXPO_PUBLIC_API_URL` to the corresponding HTTPS API URL with a `/v1` suffix.
- If Google sign-in is enabled, set the matching `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and set the same web client ID as `GOOGLE_WEB_CLIENT_ID` on that backend. Register each bundle ID and Android signing identity with Google.

| Build profile | EAS environment | App ID | Invite-link scheme |
| --- | --- | --- | --- |
| staging | preview | com.tripsee.mobile.staging | tripsee-staging |
| production | production | com.tripsee.mobile | tripsee |

Run `eas build --profile staging --platform ios` from `apps/mobile` for an internal build or use `--profile production` for a store build. The two native app IDs allow side-by-side installations. Release builds require an HTTPS API URL.

### Sign in with Apple

Use an enrolled Apple Developer team to register the staging App ID with Sign in with Apple. Create a key for the app and set `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` and `APPLE_CLIENT_ID=com.tripsee.mobile.staging` on the staging API. The private key stays on the server. Set `EXPO_PUBLIC_APPLE_SIGN_IN=1` in the Expo preview environment and rebuild to include the capability and Apple button. Use the production App ID and its own configured credentials for production. Verify live Apple sign-in and token revocation on a signed native build with a test Apple account.

Use disposable accounts to verify account deletion. It removes owned trips, memberships, and sessions. Apple accounts must confirm their Apple identity again before TripSee revokes their Apple access. A successful password reset invalidates all existing TripSee sessions. Verify that the prior password fails and the new password works.

## Verify the hosted API

From the repository root, run `node scripts/smoke-staging.mjs https://YOUR-STAGING-HOST`. The script checks that the database-backed health endpoint responds and that protected routes reject unauthenticated requests. Supply `TRIPSEE_SMOKE_EMAIL` and `TRIPSEE_SMOKE_PASSWORD` through the environment for a disposable staging test account. This also verifies login, trip creation, sync, trip removal, and logout. Use the staging app on a device to exercise Google sign-in, OTP delivery when configured, and invitation links.
