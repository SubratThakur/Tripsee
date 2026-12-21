# Staging and release builds

CI runs on pushes to main and on pull requests. It checks types, tests, Expo bundle exports, and startup of the API Docker image with PostgreSQL 18.

## Staging API

Render is the prepared hosting option. In a personal Render workspace, connect the TripSee GitHub repository and deploy the root `render.yaml` as a Blueprint. The staging API receives its database URL from Render. PostgreSQL is restricted to private connections. The API applies migrations on startup and checks database connectivity at `/health`.

The free instance can sleep, and the free database expires after 30 days. Use disposable staging data. Render's free web service blocks Gmail SMTP, so live signup needs a mail provider with an HTTPS API or a host that permits SMTP. With email setup absent, configure staging Google OAuth for signed-in device testing.

## EAS build profiles

Link `apps/mobile` to your personal Expo project before building. Create the following EAS environment variables separately in `preview` and `production`.

- Set `EXPO_PUBLIC_API_URL` to the corresponding HTTPS API URL with a `/v1` suffix.
- If Google sign-in is enabled, set the matching `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and set the same web client ID as `GOOGLE_WEB_CLIENT_ID` on that backend. Register each bundle ID and Android signing identity with Google.

| Build profile | EAS environment | App ID | Invite-link scheme |
| --- | --- | --- | --- |
| staging | preview | com.tripsee.mobile.staging | tripsee-staging |
| production | production | com.tripsee.mobile | tripsee |

Run `eas build --profile staging --platform ios` from `apps/mobile` for an internal build or use `--profile production` for a store build. The two native app IDs allow side-by-side installations. Release builds require an HTTPS API URL.

## Verify the hosted API

From the repository root, run `node scripts/smoke-staging.mjs https://YOUR-STAGING-HOST`. The script checks that the database-backed health endpoint responds and that protected routes reject unauthenticated requests. Supply `TRIPSEE_SMOKE_EMAIL` and `TRIPSEE_SMOKE_PASSWORD` through the environment for a disposable staging test account. This also verifies login, trip creation, sync, trip removal, and logout. Use the staging app on a device to exercise Google sign-in, OTP delivery when configured, and invitation links.
