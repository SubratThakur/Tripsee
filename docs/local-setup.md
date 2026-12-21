# Run TripSee with accounts and sharing

Use connected mode for email accounts, cross-device sync, invitations,
shared itineraries, expenses and polls. For sample trips without a server,
[try the demo](../README.md#try-the-demo).

## 1. Install dependencies

Use Node.js 24 and pnpm 11.25.0. Run all commands from the repository root.
The examples use a POSIX shell.

```sh
pnpm install --frozen-lockfile
```

For new email accounts, [configure email verification](email-signup.md)
before starting the API. Existing logins and Google sign-in work independently.

## 2. Start the API and database

Choose one option. Leave the API running while you start the mobile app.

### Docker Compose

Install Docker with Compose and start Docker. For a new database, generate
a password once. This preserves existing Google client settings.

```sh
if [ ! -e .env ] || ! grep -Eq '^[[:space:]]*(export[[:space:]]+)?POSTGRES_PASSWORD[[:space:]]*=' .env; then
  (umask 077 && password=$(openssl rand -hex 24) && printf '\nPOSTGRES_PASSWORD=%s\n' "$password" >> .env)
fi
```

For an existing database volume, keep its original `POSTGRES_PASSWORD`.
Git ignores the root `.env` file.

```sh
docker compose up --build
```

Compose starts PostgreSQL 18, applies migrations and starts the API.
Run `docker compose down` to stop the services and retain the database volume.

### Existing PostgreSQL

Set `DATABASE_URL` in your shell to a dedicated local development database.
Check the target before applying migrations.

```sh
pnpm --filter @tripsee/api migrate
pnpm dev:api
```

See the [API guide](../apps/api/README.md) for schema changes and migrations.

## 3. Connect the mobile app

In another terminal, check that the API can reach PostgreSQL.

```sh
curl --fail http://127.0.0.1:3000/health
```

Expect `{"ok":true}`. Choose the command for your device, then use the
corresponding key in Metro.

**iOS Simulator** on macOS — press **i**.

```sh
EXPO_PUBLIC_API_URL=http://127.0.0.1:3000/v1 pnpm dev:mobile:clear
```

**Android Studio emulator** — press **a**. The emulator reaches the host
through `10.0.2.2`.

```sh
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000/v1 pnpm dev:mobile:clear
```

On a physical phone, use a reachable HTTPS API URL ending in `/v1`.
The Compose configuration exposes the API only on the computer's loopback
interface. The Expo URL is public in the app bundle. Keep credentials out of it.

On launch, TripSee checks the API and any saved session. If you see **Can’t
reach TripSee**, check that the device can reach the server’s `/health`
endpoint and tap **Try again**. A valid saved sign-in opens your trips.

## 4. Verify sharing

1. Create an account, tap **New trip** and enter a name and destination.
2. Add an activity under **Itinerary**. Return to **Trips** and wait for the pending sync indicator to clear.
3. Open **Group → Sharing** on the trip and create a single-use link.
4. Join with a different account from **Alerts → Shared trips & invites**.

Adding a traveler's name alone does not grant access. The [sharing guide](../apps/mobile/README.md#shared-trips)
explains roles and permissions. See the [mobile guide](../apps/mobile/README.md)
for offline viewing, device storage and session behavior.

If you still see **Explore demo trips**, stop Metro and restart it with the
appropriate command from step 3. If map search is limited to saved pins,
coordinates and the built-in catalog, see [optional map providers](../apps/api/README.md#maps).
