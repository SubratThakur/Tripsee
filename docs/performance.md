# Phase 4 performance and capacity

**TripSee handled 100 and 1,000 simultaneous signed-in users locally.** The
largest test used one API process, one PostgreSQL instance and ten pooled
connections. This supports keeping the modular monolith for the initial launch.
A 1,000-user production commitment needs a run on the intended host with its
actual CPU, RAM, proxy, database and traffic mix.

## Reproduce

Use the repository's Node and pnpm versions, install dependencies, put k6 on
PATH and allow loopback ports. Run these separately from the repository root.

```sh
node --import tsx apps/api/tests/load.ts
LOAD_USERS=1000 node --import tsx apps/api/tests/load.ts
LOAD_USERS=1000 LOAD_MODE=cold node --import tsx apps/api/tests/load.ts
LOAD_USERS=1000 LOAD_MODE=steady node --import tsx apps/api/tests/load.ts
```

The harness accepts 100 or 1,000 users. Each invocation migrates and seeds
a disposable local database with distinct accounts and sessions. It ignores
DATABASE_URL. No external routing, search or media service receives traffic.

- **Burst** establishes sessions over one second. A readiness check requires
  all users to connect before a common start time two seconds after setup.
- **Cold** makes each user's first request a vote without preconnecting.
  The API and PostgreSQL are already running in both cases.
- **Steady** runs the connected burst and adds three 20-second rounds.
  Users are staggered across each round. Each checks an unchanged snapshot
  and reads the shared poll. Every fifth user also switches their vote and
  verifies the change. The refresh phase averages 110 requests/s at 1,000
  users. This is a short mixed workload, not a long-term memory test.

Each user votes on **one common poll**, saves a private two-stop trip with
two activities, searches for a pin, plans a route, pulls twice and invites
a neighboring account. The guest joins, reads and edits the itinerary,
marks visits and splits a bill. Owners check the debt, progress and updated
plan. The admin closes the poll and verifies distinct voters, the exact
50–50 split and the decision. Requests across users are concurrent, while
each user waits for their own requests to finish.

The script fails on any failed HTTP request or check, incomplete iteration
count, overall HTTP p95 at or above 1 second or refresh p95 at or above
500 ms. These are local regression thresholds chosen for this project.
k6 HTTP durations exclude connection setup and user think time. Peak RSS and
pool gauges are sampled every 10 ms. CPU time is the Node process total
during k6 execution. RSS includes the TypeScript loader and test harness.
Both measurements exclude k6 and PostgreSQL.

## Results

Local macOS arm64, 16 logical CPUs, 64 GiB RAM, Node 24, k6 2.4.0 and
embedded PostgreSQL 19 beta on the same machine. API logging was disabled.
The results below are individual runs and vary with background activity.

| Workload | Users | HTTP requests | Checks | HTTP p95 | Failed requests | Peak Node RSS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold | 100 | 1,402 | 1,803 | 51 ms | 0 | 252 MiB |
| Cold | 1,000 | 14,002 | 18,003 | 284 ms | 0 | 391 MiB |
| Burst | 100 | 1,502 | 1,903 | 67 ms | 0 | 267 MiB |
| Burst | 1,000 | 15,002 | 19,003 | 351 ms | 0 | 360 MiB |
| Steady including burst | 1,000 | 21,602 | 25,603 | 307 ms | 0 | 414 MiB |

A subsequent burst rerun with the final regression thresholds also passed
with 63.30 ms p95 at 100 users and 340.22 ms at 1,000 users.

The steady run lasted 72.13 seconds and consumed 11.14 seconds of Node CPU.
Its refresh phase alone had a 3.87 ms HTTP p95 across 3,000 bodyless
sync responses, 3,000 poll reads and 600 vote changes. The final poll had
1,000 distinct voters with 500 votes per option.

The 100-user burst used 725 ms of Node CPU over 2.96 s including
preconnection. The 1,000-user burst used 4.26 s over 5.54 s. All ten
connections were busy at peak. The pool briefly queued 90 and 990 acquisitions
respectively. The 1,000-user burst completed without hitting the five-second
pool timeout. The queue makes slower queries or a smaller CPU budget a risk.
Increasing pool size without testing PostgreSQL saturation could increase
contention. No pool increase was needed to pass these runs.

## What changed

1. **Connection acceptance and quotas.** The original 100-user cold run
   passed at 100 ms p95. At 1,000 the same workload stopped early for many
   users. Of 2,902 attempted requests, 1,329 failed. The server recorded 533
   mutation and 300 pull rejections with HTTP 429. Other requests failed at
   the transport layer, including connection resets. The listener now requests
   a backlog of 2,048, subject to the OS cap. Authenticated sync, profile and
   logout quotas use account identity so shared Wi-Fi no longer exhausts a
   single IP bucket. Login and registration keep their separate IP limits.
2. **Poll contention.** After those changes, the connected 1,000-user baseline
   passed with 886 ms HTTP p95. Every ballot waited for an exclusive trip
   lock. Shared locks now permit parallel voting and reading. Exclusive locks
   still serialize changes to membership, poll lifecycle and trip deletion.
   PostgreSQL groups identical ballots before sending them to Node. With
   both changes, poll POST p95 measured by Fastify fell from 1,192 to 428 ms
   and sync write p95 from 1,236 to 435 ms. Overall k6 p95 fell to 351 ms.
   The [query benchmark](database-performance.md) covers 10,000 trips and
   34,975 ballots, including the extra database CPU cost of grouping.
3. **Repeated sync.** [Conditional sync](sync-performance.md) removed the
   full 20,685-byte response body for unchanged data in a ten-trip test.
   The server still reads the snapshot and computes its validator.
4. **Mobile.** [Mobile measurements](mobile-performance.md) cover the cached
   startup path, notification processing, feed virtualization, thumbnail
   requests and bundle size. Phone startup time and frame rate need device tests.

## Production limits

Before sizing a VPS for 1,000 users, repeat the test from another machine
through TLS with production logging, deployed PostgreSQL and typical large
accounts. Include login bursts, larger groups, provider latency and realistic
think times. Sustain the traffic for at least 30 minutes and watch pool wait
time, memory growth, disk latency, CPU and error rates. Login uses password
hashing and an IP quota of ten attempts per minute per route. The session
fixture intentionally skips that cost. The present tests cannot establish
capacity for 1,000 simultaneous sign-ins or long-running production use.
