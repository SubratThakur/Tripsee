# PostgreSQL read performance

## Reproduce locally

From the repository root after installing dependencies, run

```sh
pnpm --filter @tripsee/api exec tsx tests/databaseBenchmark.ts
```

The [benchmark](../apps/api/tests/databaseBenchmark.ts) starts a disposable PostgreSQL instance
on loopback, migrates it, seeds synthetic data, runs `ANALYZE`, and closes the instance at exit.
It ignores `DATABASE_URL`. Fastify receives three authenticated GET requests via injection.
The Drizzle logger captures their actual SELECT statements and bound parameters in memory.
The benchmark replays each statement separately with `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON)`.
It discards three warmups and reports nearest-rank p50 and p95 over 20 executions.
The last execution supplies the row count, shared buffer hits and reads, and plan tree.

## Workload and limits

The dataset has 1,000 accounts and sessions, 10,000 private trips with 20 activities each,
and one shared board per account. Each of 999 boards has five single-choice polls and five
voters. One board has 100 polls and 100 voters, giving 5,095 polls and 34,975 ballots overall.
The authenticated user owns ten trips and participates in both measured boards.

These local Apple Silicon results use the embedded PostgreSQL 19 test package.
The sample covers warm, serial SQL execution. Planning is reported separately.
Execution time excludes network transfer, client decoding, API serialization, and
contention between concurrent transactions. Use the load harness for endpoint latency.
Repeated measurements will vary with host load and planner statistics.

## Sample results

Votes rotate across three options. The auth sample comes from the pull endpoint.
The trip lock and membership samples come from the smaller board. Times are milliseconds.
All listed final plans had zero shared block reads.

| Query | Rows returned | Planning p50 | Execution p50 | Execution p95 | Shared hits |
| --- | ---: | ---: | ---: | ---: | ---: |
| Session and account | 1 | 0.028 | 0.004 | 0.009 | 6 |
| Owner pull | 10 | 0.009 | 0.008 | 0.014 | 12 |
| Live trip lock | 1 | 0.007 | 0.004 | 0.009 | 5 |
| Membership | 1 | 0.008 | 0.002 | 0.003 | 3 |
| Five polls with creators | 5 | 0.033 | 0.009 | 0.016 | 14 |
| Grouped choices from 25 votes | 15 | 0.014 | 0.016 | 0.024 | 17 |
| 100 polls with creators | 100 | 0.033 | 0.073 | 0.085 | 30 |
| Grouped choices from 10,000 votes | 300 | 0.087 | 2.205 | 2.325 | 398 |

The uncompressed HTTP bodies measured 18,217 bytes for pull, 1,618 bytes for the small
board and 31,920 bytes for the large board. Pull used the owner prefix of the trip primary
key and sorted ten snapshots. Auth used both primary keys. The poll lists used
`polls_trip_created_idx`. The smaller ballot lookup used the composite ballot primary
key. The larger one scanned the table to aggregate 29% of its rows. These plans support
keeping the current indexes. Recheck if a small board starts scanning the full ballot table.

## Grouping trade-off

The large board returned 300 grouped rows from 10,000 votes, reducing the rows sent
from PostgreSQL to Node by 97%. The number of groups depends on how many distinct
choice arrays voters submit. Multiple-choice polls with many different selections
can approach one group per vote.

For a controlled comparison, all voters chose the same option in a separate run
(set `UNANIMOUS=1` before the command). Before grouping, the large ballot query returned
10,000 rows at 1.233 ms median database execution. Grouping returned 100 rows at
2.135 ms. Both HTTP responses were 31,820 bytes. This moves work into PostgreSQL
and reduces driver decoding. Check end-to-end load and database CPU together before
extrapolating to a hosted deployment.
