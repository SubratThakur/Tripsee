# Mobile performance

## Notification preview during hydration

The app computes the notification preview on the JS thread after reading trips from storage and whenever the trips array changes. It used to create and sort a full list of eligible notifications before keeping the first 50. A large account paid that sorting cost before seeing the feed.

The preview now retains at most 50 items in its sorted array. It ignores candidates older than the last visible entry once full, and inserts after equal timestamps to preserve stable ordering. It still scans the account and constructs candidate objects. The bounded array does not limit the size of cached trip data.

### Reproduce

After installing workspace dependencies, run from the repository root.

```sh
cd apps/mobile
TRIPSEE_BENCH=1 pnpm exec vitest run tests/mobilePerformance.test.ts --reporter verbose --silent=false
```

The fixture models one account with 100 trips and 50 comments per trip. One comment per trip comes from the viewer, leaving 4,900 eligible events. Conversations are ordered with overlapping times across trips. The reference implements the original full sort for this comments-only fixture. Each function runs 30 warmups followed by 200 timed calls, alternating order. Fixture construction is outside the timed section.

| Implementation | Median | p95 | Maximum retained preview candidates |
| --- | ---: | ---: | ---: |
| Full sort reference | 0.977 ms | 1.102 ms | 4,900 |
| Bounded preview | 0.206 ms | 0.303 ms | 50 |

Recorded on macOS arm64 with Node 24.20.0 and Vitest 4.1.12. The pre-change app measured 0.981 ms median on the same workload. The timing test is opt-in. The regular suite checks equivalence at multiple sizes, cutoff ties, mixed notification kinds and thumbnail URL handling. These timings are a JS microbenchmark. They do not measure native cold start, Hermes execution, heap usage or concurrent server load.

## Feed and cover images

- The main feed previously constructed every card with a vertical ScrollView. FlatList requests four cards initially, renders additional batches of up to four and uses a seven-viewport window. Variable-height content remains measured at layout time. A 100-trip account starts with four requested cards instead of 100. More cells mount as layout and scrolling progress.
- The default unfiltered feed reuses the trips array. Category and text searches still check all destinations.
- The 72-point profile thumbnail requests a 216 × 216 crop for each known catalog image, enough for a 3× screen. The previous request specified width 1,200. The app leaves the full cover, device files and unrecognized URLs unchanged. Byte savings depend on the image provider, caching and codec. A separate thumbnail can require an additional request if a full cover was cached.

## Device verification still needed

On a release build, compare first useful feed paint, memory after repeated feed/profile navigation, image transfer bytes and dropped frames during fast scrolling. Exercise multi-destination search, category changes, empty results, pull-to-refresh, like actions and opening cards after scrolling. Include larger text and a narrow device. The JS benchmark cannot establish scrolling smoothness or startup time on a phone. Maestro was unavailable for this run.

## Cached startup and bundle size

A follow-up benchmark with the same 100-trip fixture measured JSON parsing,
trip normalization and notification preview together at 1.086 ms median and
1.268 ms p95 across 200 timed iterations after 30 warmups. It excludes disk
I/O, the native bridge, JS runtime initialization and rendering.

Connected Expo exports produced the following Hermes bytecode sizes.
The additional 2,532 bytes on each platform include the mobile sync changes.

| Platform | Before Phase 4 | After Phase 4 |
| --- | ---: | ---: |
| iOS | 3,064,521 bytes | 3,067,053 bytes |
| Android | 3,082,496 bytes | 3,085,028 bytes |
