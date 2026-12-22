# TripSee web beta

Open the [TripSee web beta](https://gettripsee.github.io/) in Safari and tap **Install TripSee** for instructions. Open the Share menu, choose **Add to Home Screen**, enable **Open as Web App** if shown, then tap **Add**. The icon opens the beta from the Home Screen. If you installed the earlier beta, add the new address from Safari to switch your Home Screen shortcut. [Apple’s instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)

The public beta uses the Cloud Run API. Create an account with an email code, then plan and share trips. The route view shows a diagram and a stop list. Edits save automatically. Open or return to a trip to fetch changes, or pull down or use the refresh button to update it. Reloading requires signing in again because the browser beta keeps credentials in memory.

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

Publish the contents to the root of `main` in the Pages repository and confirm the HTTPS homepage, manifest, icon and bundle all load. Check Safari on an iPhone before sharing a changed build. Expo inlines public variables. Keep account credentials and server secrets out of the export.

For a local-only demo, omit the API URL assignment and use `env -u EXPO_PUBLIC_API_URL` to clear any inherited API URL. See the [Cloud Run beta guide](cloud-run-beta.md) for backend deployment, migrations, email and alerting.
