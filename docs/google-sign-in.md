# Set up Google sign-in for TripSee

For the public web beta, start with [Enable the mobile web beta](#enable-the-mobile-web-beta).
For local native development, if `.env` and `apps/mobile/.env.local` already contain the required Google IDs, skip to [Run a native build](#run-a-native-build).

Use a private browser window and sign in with your **personal Gmail account**.
A native build uses a Web client for ID tokens and a platform client for each native platform you build. The mobile web beta needs only a Web client. Never paste a client secret into TripSee or chat.

## 1. Create a personal project

1. Open [Create a project](https://console.cloud.google.com/projectcreate).
   Use **TripSee** and **No organization**. If a work organization is selected
   or required, switch to your personal account before proceeding.
2. Select that project in [Google Auth Platform](https://console.cloud.google.com/auth/overview).
   Choose **Get started**, enter **TripSee**, use your personal email for support
   and developer contact, and select **External**. Review the consent terms yourself.
3. In [Audience](https://console.cloud.google.com/auth/audience), keep the app in
   testing and add your Gmail address as a test user. Use only basic sign-in
   scopes for identity, email and profile. TripSee needs no Gmail inbox access.

## 2. Register the clients

In [Clients](https://console.cloud.google.com/auth/clients), choose **Create client**
for each applicable row. The app IDs below are defaults for this repository.
If you own a different registered identifier, set `TRIPSEE_APP_ID` in
`apps/mobile/.env.local` before building and register that same ID instead.

| Client type | Enter in Google Cloud | Save for the next step |
| --- | --- | --- |
| Web application | For the mobile web beta, add `https://gettripsee.github.io` to Authorized JavaScript origins. The popup flow uses no redirect URI. Native-only clients can leave the origins empty. | Web client ID |
| iOS | Bundle ID `com.tripsee.mobile` | iOS client ID |
| Android | Package `com.tripsee.mobile` and the signing certificate SHA-1 below | Google matches the package and certificate automatically |

The bundled Expo debug keystore for this checkout has SHA-1
`5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`.
Use it only for local builds signed by that template. Verify the actual debug
fingerprint with `./gradlew signingReport` inside the generated Android folder.
Register separate Android clients for other signing keys, including Google Play
App Signing for production. Keep production credentials separate from local tests.

## 3. Connect the app and API

First follow [local setup](local-setup.md) to configure the database password if using Compose. Then run this from the repository root.

```sh
pnpm setup:google
```

Paste the Web and iOS client IDs when prompted. Both end in
`.apps.googleusercontent.com`. Leave iOS blank only for Android-only builds.
This updates the ignored root `.env` for Compose and local API development and
`apps/mobile/.env.local` for Expo. The iOS URL scheme is generated automatically.
For deployed APIs, set `GOOGLE_WEB_CLIENT_ID` in the server environment.
Use HTTPS for deployed endpoints.

## Enable the mobile web beta

Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` for the web export and set `GOOGLE_WEB_CLIENT_ID` to the same public ID in Cloud Run. Use a personal OAuth project. Open the beta in Safari on iPhone or iPad, or in Chrome on Android, and choose **Sign in → Sign in with Google**. If the consent screen is in Testing, use a Google account listed as a test user. See [Google’s web sign-in setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

## Run a native build

Follow [local setup](local-setup.md) for a PostgreSQL database and the API.
Rebuild the Compose API with `docker compose up -d --build api`, or apply
`pnpm --filter @tripsee/api migrate` and restart `pnpm dev:api` for a local server.
The migration is `0007_google_identity`.

Use a native development build. Expo Go cannot run the Google module.
Stop any running Metro server. Use the matching simulator command below.
For a physical phone, replace the URL with your reachable HTTPS endpoint.

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=http://127.0.0.1:3000/v1 pnpm exec expo run:ios
# or
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000/v1 pnpm exec expo run:android
```

If the Google button is missing after changing IDs, stop Metro and run
the matching [mobile command with a clean cache](local-setup.md#3-connect-the-mobile-app).
Reopen the installed native app.

For iOS Simulator builds, keep Xcode's default simulator signing enabled.
Setting `CODE_SIGNING_ALLOWED=NO` can cause Keychain error `-34018` after
Google consent, before the API receives a request. Rebuild with the iOS
command above to restore the simulator's application identifier.

Choose **Sign in** and use the Google button with a test account. Sign out and
repeat to confirm that the same trips return. An existing password account
must continue using email and password. Google credentials never auto-link by
email. Password login accepts Gmail addresses too.

See [Google consent setup](https://developers.google.com/workspace/guides/configure-oauth-consent),
[OAuth clients](https://developers.google.com/workspace/guides/create-credentials),
[ID token verification](https://developers.google.com/identity/sign-in/web/backend-auth)
and [Expo Google authentication](https://docs.expo.dev/guides/google-authentication/).
