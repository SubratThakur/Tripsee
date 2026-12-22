# TripSee

TripSee is a mobile app for planning trips with friends. Build a day-by-day
itinerary, map your stops, track visits, split expenses and vote on group plans.

[See the screens](docs/mobile-ux.md) · [Browse all guides](docs/README.md)

## Try the web beta

Open **[gettripsee.github.io](https://gettripsee.github.io/)** to create an account and plan a trip.

### Add TripSee to your iPhone Home Screen

1. Open the beta in **Safari** and tap **Share**. If Share is tucked away, open Safari’s page menu first.
2. Choose **Add to Home Screen**.
3. Turn on **Open as Web App** if shown, then tap **Add**.
4. Open **TripSee** from your Home Screen.

For setup and deployment details, see the [web beta guide](docs/web-beta.md).

## Try the demo

Use Node.js 24 and pnpm 11.25.0. From the project root, run these commands
with `EXPO_PUBLIC_API_URL` unset.

```sh
pnpm install --frozen-lockfile
pnpm dev:mobile
```

Press **i** for an iOS simulator or **a** for an Android emulator.
Choose **Explore demo trips** to try the sample plans. The demo saves changes
on your device and needs no server.

## Plan together

Follow the [connected setup guide](docs/local-setup.md) to start the API,
PostgreSQL and mobile app. Create a trip, let it sync, then open
**Group → Sharing** to invite someone. Owners, admins and travelers can
[view ongoing trips offline](apps/mobile/README.md#offline-viewing).

[Set up email verification](docs/email-signup.md) · [Set up Google sign-in](docs/google-sign-in.md)

## Find a guide

| I want to… | Read |
| --- | --- |
| Plan a route or track visits | [Itineraries](apps/mobile/README.md#planning-a-route) · [Maps](apps/mobile/README.md#search-and-map-planning) · [Tracking](apps/mobile/README.md#tracking) |
| Coordinate with friends | [Sharing](apps/mobile/README.md#shared-trips) · [Expenses](apps/mobile/README.md#expenses) · [Polls](apps/mobile/README.md#polls) |
| Work on the app | [Mobile](apps/mobile/README.md) · [API and migrations](apps/api/README.md) · [Architecture decisions](docs/README.md#feature-guides) |
| Prepare a release | [iOS production release](docs/production.md) · [Staging and build profiles](docs/staging.md) · [Operations](docs/operations.md) · [Load tests](docs/performance.md) |

## Run checks

Run `pnpm typecheck` and `pnpm test` from the project root. Integration tests
start a temporary PostgreSQL database and need local ports.
