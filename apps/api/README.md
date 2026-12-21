# TripSee API

One Fastify process serves the mobile app. See [local setup](../../docs/local-setup.md).
Open [the OpenAPI 3.1 document](http://127.0.0.1:3000/openapi.json) while
running. Request and response schemas live in packages/shared/src/index.ts.
The health check reads PostgreSQL. Requests log route, method, status and latency.

[Configure the email sender](../../docs/email-signup.md) before enabling signup.
POST /v1/auth/register/code with an email returns 204 after SMTP acceptance.
POST /v1/auth/register requires the six-digit string `code`, email, password (12–128 characters),
fullName, phone (7–15 digits) and gender (Woman, Man, Non-binary, Other or Prefer not to say).
Login takes email and password. POST /v1/auth/google accepts a Google ID token
in `idToken`. See [Google setup](../../docs/google-sign-in.md). Send the returned
token in the Authorization header as Bearer followed by a space and the token.
Sessions expire after seven days. Logout revokes the current token. GET /v1/me
returns the profile and preferences. Errors have the shape
`{"error":{"code":"…","message":"…"}}`.

## Offline trips

Authenticated `GET /v1/offline/trips?date=2026-12-21` returns a complete
replacement snapshot for the device’s local calendar day. It includes the
account ID, save time, session expiry and eligible trips. An empty list clears
the previous copy. Read the [offline access decision](../../docs/decisions/009-offline-trips.md)
for role checks and refresh behavior. This endpoint uses existing tables. Deploy
the API before the updated mobile client.

## Owner sync

POST /v1/sync/mutations accepts 1–40 unique mutations, one per entity key, up to
1 MiB per request. Use a UTC ISO timestamp within five minutes of the present
or in the past. A trip upsert carries the full trip with matching ID and
edit time. Deletes omit data. Profile and preference writes target me.

```json
{"items":[{"id":"m1","entity":"preferences","entityId":"me","op":"upsert",
"updatedAt":"2026-01-01T00:00:00.000Z","data":{"currency":"INR","publicProfile":false,"pushNotifications":false}}]}
```

Validation precedes the transaction. Valid edits commit together. Stale edits
are reported separately and skipped. Deletion wins equal timestamps.
GET /v1/sync/changes returns the signed-in owner's current snapshots and
deleted IDs. Retain the ETag after applying a snapshot and send it as
If-None-Match for unchanged pulls. A matching validator returns HTTP 304
with no body. Reset the validator on account change and before uploading
local edits. The optional since parameter is reserved. Deletion clears the JSON
and retains the ID and version to suppress old retries. Removing an account
from the database cascades to its sessions and trips.

Change src/schema.ts then run `pnpm --filter @tripsee/api generate` from the
workspace root. Review and retain the SQL and metadata together. Back up the
database before running `pnpm --filter @tripsee/api migrate`. Compose runs
migrations automatically on API startup. Keep migrations additive when older
clients or servers are running.

## Destinations and itinerary

Run migration 0001 before the API upgrade. See [ADR 002](../../docs/decisions/002-itinerary.md)
for old client compatibility. A trip mutation still sends the complete snapshot.
The following fields illustrate a route with a scheduled stop and an idea.

```json
{
  "destination": "Goa",
  "destinations": [{"id":"west","name":"Goa"},{"id":"south","name":"Kochi"}],
  "startDate": "2028-02-28",
  "endDate": "2028-02-29",
  "totalDays": 2,
  "activities": [
    {"id":"a","title":"Fort","day":2,"destinationId":"south","category":"Museum",
     "status":"planned","confirmation":"confirmed","startTime":"09:30",
     "durationMinutes":60,"transport":"Road","travelMinutes":20},
    {"id":"b","title":"Swim","day":0,"category":"Beach","status":"planned"}
  ]
}
```

Routes contain 1–30 stops. Names can repeat, IDs must be unique and the
first name must match destination. Activity IDs are unique per trip. Every
destinationId must refer to a stop. Reassign or unlink activities before
removing a stop. Use whole days 1–365 within the trip, or zero for ideas.
Use 24-hour HH:mm for timed bookings, 1–1440 minutes for duration and
0–1440 minutes for manual travel. Legacy activities without confirmation
can retain free-text times. The API returns 400 for invalid batches.

## Maps

Apply migration 0002 with the existing migrate command. It enforces paired
latitude and longitude within geographic bounds on destination pins.
The API validates activity pins too. Both kinds of pin sync in the existing
trip snapshot along with optional location labels and a preferred routeMode.

Both endpoints require a bearer session and each allows 30 requests per minute
per account. The API never accepts a provider URL in a request.

- GET /v1/places/search?q=Geneva accepts 2–120 characters. Returns up to
  eight matches with short, label, lat and lng. Saved pins have priority,
  followed by catalog results and optional Photon matches. Source is local,
  photon or fallback. A provider failure can return an empty fallback list.
- POST /v1/routes/plan takes mode and 2–30 points in travel order. Each point
  contains only lat and lng. Returns meters, seconds, per-leg metrics, geometry
  and source (osrm, estimate or fallback). The following request previews a
  walk with two pins.

```json
{"mode":"Walking","points":[{"lat":48.8584,"lng":2.2945},{"lat":48.8606,"lng":2.3376}]}
```

Configure optional **server** variables in the root .env for Compose, or export
them before starting the API locally. Restart the API after changes. Use trusted
base URLs reachable from the API container. Keep provider credentials out of
the client. Use HTTPS outside a private network.

| Variable | Service |
| --- | --- |
| PHOTON_URL | Photon base URL. The API appends /api/ |
| OSRM_DRIVING_URL | OSRM base URL with road data prepared for cars |
| OSRM_WALKING_URL | OSRM base URL with walking data prepared for pedestrians |

For occasional local testing, set `PHOTON_URL=https://photon.komoot.io`.
The public demo requires no API key and has no availability guarantee.
Use your own Photon instance for sustained or production traffic.
Search suggestions send the typed query to the configured provider.
[Photon demo server policy](https://github.com/komoot/photon#demo-server)

Use distinct OSRM instances or a profile-aware proxy. The [OSRM API](https://project-osrm.org/docs/v5.24.0/api/)
uses profiles selected during data preparation. Changing only the URL path
cannot turn car data into pedestrian routes. Provider calls have a three-second
deadline, no redirects and response limits of 256 KiB for search and 1 MiB for
routing. Search text and route coordinates are sensitive. Avoid recording query
strings or upstream request paths in reverse proxy and provider logs.

## Sharing

Apply migration 0003 before upgrading the API. Drain older API writers before
enabling shared edits. GET /v1/sync/changes includes a revisions array keyed by
owner trip ID. Send its revision as baseRevision alongside data in owner upserts.
Keep shareId and revision outside the snapshot. Legacy clients will receive stale
rejections after a collaborator saves. Upgrade these clients before sharing.

All routes below require a session and use the prefix /v1/sharing.
See [ADR 004](../../docs/decisions/004-sharing.md) for permissions and conflicts.

| Request | Purpose |
| --- | --- |
| GET /inbox | List joined trips and targeted invitations |
| GET /{shareId}/access | Read members and manageable pending invitations |
| POST /{shareId}/invitations | Send role and optional account email. Omit email for a single-use link |
| POST /accept | Send either an inbox id or a link token in the JSON body |
| DELETE /inbox/{id} | Decline a targeted invitation |
| DELETE /{shareId}/invitations/{id} | Revoke a pending invitation |
| PATCH or DELETE /{shareId}/members/{userId} | Set role or remove membership |
| GET /{shareId}/itinerary | Read role, revision and shared trip projection |
| PUT /{shareId}/itinerary | Send revision, activities without details, optional totalDays and routeMode. Reload after HTTP 409 |

Keep request bodies and returned tokens out of logs. Expired invites are ignored
and can be pruned with `DELETE FROM invitations WHERE expires_at <= now()`.

## Tracking

Apply migration 0004_tracking. Owner sync and shared itinerary saves accept
activity status `planned`, `completed` or `skipped` and an optional trip-level
`visitedDestinationIds` array of unique destination IDs. Use `[]` to clear visits.
See [ADR 005](../../docs/decisions/005-tracking.md) for counting and legacy rules.

GET /v1/sharing/{shareId}/progress returns counts for an owner or member from
one revision. Obtain the UUID from owner sync revisions or the shared inbox.

```json
{
  "revision": 2,
  "activities": {"visited": 1, "pending": 1, "skipped": 1, "total": 3, "percent": 33},
  "destinations": {"visited": 1, "total": 2, "percent": 50}
}
```

## Expenses

Apply migration 0005_expense_ledgers before deploying the API. GET
`/v1/sharing/{shareId}/expenses` returns currency, budgetMinor, participants,
actorId, role, revision, entries, total spending, individual balances and
suggested settlements. A positive netMinor indicates credit. Use returned active
account IDs for payer and participants. The private trip budget and expenses
are excluded. See [ADR 006](../../docs/decisions/006-expenses.md) for permissions.

POST to the same route with the last ledger revision and one change. For example,
an equal split of 10.01 gives the first participant 5.01 and the second 5.00.

```json
{
  "revision": 0,
  "change": {
    "op": "add",
    "entry": {
      "kind": "expense", "title": "Taxi", "category": "Taxi", "amountMinor": 1001,
      "paidBy": "11111111-1111-4111-8111-111111111111",
      "sharedWith": ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"],
      "splitType": "equal"
    }
  }
}
```

For custom splits, set splitType to custom and supply customSplits keyed by
each participant ID with integer minor amounts. An edit requires id and the
complete replacement entry. A delete takes only op and id. Settings take
currency and budgetMinor, with null clearing the budget. For a repayment use
the exact suggested amount, paidBy set to from and sharedWith containing only
to, an equal split and kind repayment. The server assigns entry identity,
creation time and creator. Successful writes return the updated ledger.
After HTTP 409 or an uncertain write result, reload and review before retrying.

## Polls

Apply migration `0006_group_polls` before starting the updated API.
Authenticated GET and POST requests to `/v1/sharing/{shareId}/polls`
return the caller's board, with `canCreate` and newest-first `polls`.
Each poll includes option counts, voterCount, leaders, myChoices,
canManage and canVote. See [ADR 007](../../docs/decisions/007-polls.md)
for role rules, expiry and ballot retention.

Send one of these bodies per POST, using the poll UUID returned by create.

```jsonl
{"op":"create","poll":{"title":"Lunch?","type":"multiple","options":["Soba","Udon","Curry"]}}
{"op":"vote","id":"<poll UUID>","choices":[0,2]}
{"op":"vote","id":"<poll UUID>","choices":[]}
{"op":"close","id":"<poll UUID>","decision":0,"decisionNote":"Table booked"}
{"op":"delete","id":"<poll UUID>"}
```

Use `single` for one choice or `yesno` with an empty options array for
automatic Yes and No labels. Optional fields include description and a future
UTC ISO deadline. Choices and decisions are zero-based. A vote replaces
the full selection. Empty choices withdraw it. Closing with no decision is
allowed. A malformed ballot returns 400, insufficient access 403, a missing
poll or trip 404 and voting after expiry or closure 409. Refresh before
retrying a create after a connection failure to avoid duplicate polls.
