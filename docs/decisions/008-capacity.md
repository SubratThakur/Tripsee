# ADR 008 — Capacity for signed-in travelers

## Context

The first 1,000-user run hit both the TCP accept queue and the shared IP
quota. A later run with those issues resolved showed long waits when many
members voted on one trip. Unchanged owner snapshots also transferred the
same body every 20 seconds. See the [capacity report](../performance.md)
for measurements and reproduction steps.

## Decision

Keep one Fastify service with the existing ten-connection pool. Request a
2,048-connection listen backlog. Apply sync, profile and logout limits after
authentication by account. Keep the IP limits on login and registration.
The reverse proxy must also handle reconnect bursts and protect the API
from excess traffic before authentication.

Use shared PostgreSQL trip locks for independent ballots and poll reads.
Permission changes and finalization keep exclusive locks. Aggregate identical
ballots in the database. Use account-scoped HTTP validators to skip redundant
sync bodies. Retain full snapshots for first loads and changed responses.

## Consequences

The local measurements support this design through the tested bursts.
Pool contention and full snapshot reads remain the main scaling risks.
A larger pool, external cache or additional API processes would need
measurements on the deployment host. Rate-limit counters currently live in
one process. Revisit shared enforcement before scaling horizontally.
