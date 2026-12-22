# TripSee web beta

Open the [TripSee web beta](https://subratthakur.github.io/Tripsee/) in Safari. Open the Share menu, choose **Add to Home Screen**, enable **Open as Web App** if shown, then tap **Add**. The icon opens the beta from the Home Screen. [Apple’s instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)

The beta loads sample trips and supports local planning without an account. Edits stay in the browser or Home Screen app that made them. Clearing website data can remove those edits. Use sample details when trying the beta. The route view shows a diagram and a stop list. The beta needs a connection to load, and it has no live shared trips, invitations, or account recovery.

## Build and publish

The public GitHub Pages site uses `gh-pages` as its publishing branch. Only generated public files belong on this branch. From the repo root, build with Node 24 and the workspace's pnpm version:

```sh
pnpm install --frozen-lockfile
env -u EXPO_PUBLIC_API_URL -u EXPO_PUBLIC_TRIPSEE_VARIANT \
  EXPO_NO_DOTENV=1 TRIPSEE_WEB_BASE_PATH=/Tripsee \
  pnpm --filter @tripsee/mobile exec expo export --platform web \
  --output-dir /tmp/tripsee-pages-dist
touch /tmp/tripsee-pages-dist/.nojekyll
```

Publish the contents to the root of `gh-pages` and confirm the HTTPS homepage, manifest, icon and bundle all load. Check Safari on an iPhone before sharing a changed build. Expo inlines public variables. Keep account credentials and server secrets out of the export.
