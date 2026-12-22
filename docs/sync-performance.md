# Conditional owner sync

The benchmark used a 20-second polling schedule. TripSee now fetches on navigation, foregrounding, and manual refresh, and saves edits as they happen. On the local Fastify
and PostgreSQL fixture with 10 trips and 20 activities per trip, two requests
for the same data produced these results.

| GET /v1/sync/changes | Status | HTTP response body |
| --- | --- | ---: |
| Full pull | 200 | 20,685 bytes |
| Unchanged pull with If-None-Match | 304 | 0 bytes |

The test measures body lengths on loopback without a reverse proxy. The HTTP
headers, request, TLS overhead in production and any proxy compression are
outside that comparison. A 304 still takes a round trip. The server still
reads all owner rows and serializes the snapshot to compute the validator.
This change targets network transfer, mobile parsing and state writes.

Run the measurement from the repository root with local ports available.

```sh
pnpm exec vitest run apps/api/tests/conditionalSync.test.ts --reporter=verbose --silent=false
```

## Correctness

- The authenticated handler computes a weak ETag over the account ID, trip
  snapshots, revision metadata and tombstone IDs in a deterministic order.
  The changing server clock is excluded. The response varies by Authorization
  and retains Cache-Control no-store. No shared cache holds account data.
- The mounted sync engine holds only the validator in memory alongside its
  pinned session. The first fetch after sign-in or remount gets the full body.
  A matching 304 skips parsing, reconciliation and a storage write. The displayed
  sync time remains the time of the last applied snapshot or acknowledged push.
- The engine clears the validator before pushing queued mutations. This allows
  stale edits to be corrected from a full response even when the server data
  stayed unchanged. The session is checked again after network operations.
  Pending local edits still take precedence during reconciliation.
- Changed responses must pass the shared schema before the engine can retain
  a new validator. Clients omitting If-None-Match keep receiving full snapshots.
- The integration test exercises empty accounts, account switching, a shared
  itinerary edit, deletion, repeated pulls and revoked credentials.
