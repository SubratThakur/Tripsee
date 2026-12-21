import { coverOptions, profileThumbnail } from "../src/theme/coverImages";
import { expect, test } from "vitest";
import { normalizeTrip } from "../src/state/reconcile";
import type { Trip } from "../src/state/types";
import { buildNotifications, type AppNotification } from "../src/core/notifications";

function fixture(size: number): Trip[] {
  return Array.from({ length: size }, (_, index) => ({
    id: String(index), name: "Weekend " + index, createdBy: "Taylor", destination: "Geneva",
    createdAt: "2026-01-01T00:00:00.000Z", visibility: "private", travelers: 2,
    members: [], polls: [], tripExpenses: [], likedBy: [], media: [], activities: [],
    comments: Array.from({ length: 50 }, (_, j) => ({
      id: index + "-" + j, author: j === 1 ? "Taylor" : "Alex", message: "See you there",
      // Each conversation is ordered. Ties across trips exercise stable ordering.
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, j * 10 + index % 37)).toISOString(),
    })),
  }));
}

// Reference for these owner-only conversations, using the original full sort.
function reference(trips: Trip[]): AppNotification[] {
  const out: AppNotification[] = [];
  for (const trip of trips) {
    for (const comment of trip.comments) {
      if (comment.author === "Taylor") continue;
      out.push({
        id: "cm-" + comment.id, icon: "💬", title: comment.author + " commented on " + trip.name,
        body: comment.message, createdAt: comment.createdAt, tripId: trip.id,
      });
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
}

test.each([0, 1, 2, 100])("notification previews keep newest 50 in stable order across %i trips", size => {
  const trips = fixture(size);
  expect(buildNotifications(trips, "Taylor")).toEqual(reference(trips));
});

test.runIf(process.env.TRIPSEE_BENCH === "1")("notification preview benchmark", () => {
  const trips = fixture(100);
  const baseline = () => reference(trips);
  const current = () => buildNotifications(trips, "Taylor");
  function sample(run: () => AppNotification[]) {
    const start = performance.now();
    run();
    return performance.now() - start;
  }
  const raw = JSON.stringify({ trips });
  const hydrate = () => {
    const cached: { trips: Trip[] } = JSON.parse(raw);
    return buildNotifications(cached.trips.map(normalizeTrip), "Taylor");
  };
  expect(hydrate()).toEqual(current());
  const before: number[] = [], after: number[] = [], startup: number[] = [];
  for (let i = 0; i < 30; i++) { baseline(); current(); }
  for (let i = 0; i < 200; i++) {
    if (i % 2) before.push(sample(baseline));
    after.push(sample(current));
    if (!(i % 2)) before.push(sample(baseline));
  }
  for (let i = 0; i < 30; i++) hydrate();
  for (let i = 0; i < 200; i++) startup.push(sample(hydrate));
  for (const [label, times] of [["full sort", before], ["app", after], ["parse + normalize + preview", startup]] as const) {
    times.sort((a, b) => a - b);
    console.log(label, "p50", times[99].toFixed(3), "p95", times[189].toFixed(3), "ms");
  }
});

test("newer membership and poll events displace older comments, preserving tie order", () => {
  const trips = fixture(2);
  const first = trips[0];
  const createdAt = "2026-07-07T12:00:00.000Z";
  first.updatedAt = createdAt;
  first.polls.push({ id: "poll", title: "Lunch?", createdBy: "Alex", type: "yesno", options: [], createdAt });
  first.members.push({ id: "guest", role: "traveler", name: "Alex" });
  first.likedBy.push("Alex");
  const results = buildNotifications(trips, "Taylor");
  expect(results.map(item => item.id)).toEqual([
    "pl-poll", "mem-0-guest", "like-0", ...reference(trips).slice(0, 47).map(item => item.id),
  ]);
});

test("profile thumbnail requests are bounded to the size of a 3x row", () => {
  for (const { url } of coverOptions) {
    const thumbnail = new URL(profileThumbnail(url)!);
    expect(thumbnail.pathname).toBe(new URL(url).pathname);
    expect(thumbnail.searchParams.get("w")).toBe("216");
    expect(thumbnail.searchParams.get("h")).toBe("216");
    expect(thumbnail.searchParams.get("fit")).toBe("crop");
  }
});

test("local, missing, and signed image sources are passed through", () => {
  for (const value of [undefined, "file:///tmp/photo.jpg", "ph://123", coverOptions[0].url + "&signature=example"]) {
    expect(profileThumbnail(value)).toBe(value);
  }
});
