# TripSee web beta

Open the [TripSee web beta](https://gettripsee.github.io/) in Safari and tap **Install TripSee** for instructions. Open the Share menu, choose **Add to Home Screen**, enable **Open as Web App** if shown, then tap **Add**. The icon opens the beta from the Home Screen. If you installed the earlier beta, add the new address from Safari to switch your Home Screen shortcut. [Apple’s instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)

On Android, open the beta in Chrome and tap **Install TripSee**. If Chrome doesn't open an install prompt, use its three-dot menu and choose **Install and create shortcut → Install**. [Google’s instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)

The public beta uses the Cloud Run API. Open it on a supported phone or tablet. Desktop browsers show an introduction and a link you can copy to your device. Create an account with an email code or [sign in with Google](google-sign-in.md#enable-the-mobile-web-beta). Edits save automatically. Open or return to a trip to fetch changes, pull down, or choose **Refresh trips** at the end of the trip list.

TripSee restores your sign-in when you reload the same browser tab. Safari and an installed Home Screen app use separate storage, so sign in separately the first time you open the Home Screen app.

In a trip’s **Map** tab, drag to pan and pinch with two fingers to zoom. Tap the search icon for place suggestions, then pick an itinerary day for a result. The beta uses [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) and the [Photon demo server](https://github.com/komoot/photon#public-demo-server) for occasional searches. Both need an internet connection and have no uptime guarantee. Configure a Photon endpoint with Cloud Run’s `PHOTON_URL` variable.

## Build and publish

The public site publishes the root of `main` in the [GetTripSee Pages repository](https://github.com/gettripsee/gettripsee.github.io). Only generated public files belong in that repository. From the source repo root, build with Node 24 and the workspace's pnpm version:

```sh
pnpm install --frozen-lockfile
env -u EXPO_PUBLIC_TRIPSEE_VARIANT -u TRIPSEE_WEB_BASE_PATH \
  EXPO_PUBLIC_API_URL=https://tripsee-beta-api-zax3ffaeoa-as.a.run.app/v1 \
  EXPO_NO_DOTENV=1 \
  pnpm --filter @tripsee/mobile exec expo export --platform web \
  --output-dir /tmp/tripsee-pages-dist
touch /tmp/tripsee-pages-dist/.nojekyll
```

Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in the export environment to include Google sign-in. It must match `GOOGLE_WEB_CLIENT_ID` on the Cloud Run service. Publish the contents to the root of `main` in the Pages repository and confirm the HTTPS homepage, manifest, icon and bundle all load. Check Safari on an iPhone before sharing a changed build. Expo inlines public variables. Keep account credentials and server secrets out of the export.

For a local-only demo, omit the API URL assignment and use `env -u EXPO_PUBLIC_API_URL` to clear any inherited API URL. See the [Cloud Run beta guide](cloud-run-beta.md) for backend deployment, migrations, email and alerting.
