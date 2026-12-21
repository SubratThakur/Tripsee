import { expect, test, vi } from "vitest";
import { activityProgress, batchSchema, tripProgress, type Trip } from "@tripsee/shared";
import { routeStops } from "../src/state/route";
import { buildPushItems } from "../src/sync/syncService";
import { createActions, initialState } from "../src/state/usePersistedAppState";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

const trip: Trip = {
  id: "t", name: "Return", destination: "Port", travelers: 1, createdAt: new Date().toISOString(),
  createdBy: "Sam", visibility: "private", members: [], likedBy: [], comments: [], polls: [], media: [], tripExpenses: [],
  destinations: [{ id: "out", name: "Port", lat: 0, lng: 0 }, { id: "back", name: "Port", lat: 0, lng: 0 }],
  activities: [
    { id: "a", title: "Walk", category: "Activity", status: "planned", day: 1, lat: 0, lng: 0, destinationId: "out" },
    { id: "b", title: "Beach", category: "Beach", status: "skipped", day: 2 },
    { id: "idea", title: "Idea", category: "Activity", status: "completed", day: 0 },
  ],
};

function session() {
  let state = { ...initialState, trips: [trip] };
  const actions = createActions(update => { state = update(state); });
  return { actions, read: () => state, plan: () => state.trips[0] };
}

test("scheduled status changes update maps and coalesce offline without changing destination visits", () => {
  const { actions, plan, read } = session();
  expect(activityProgress([])).toEqual({ total: 0, visited: 0, pending: 0, skipped: 0, percent: 0 });
  actions.setActivityStatus("t", "missing", "completed");
  actions.setActivityStatus("t", "a", "planned");
  expect(read().outbox).toHaveLength(0);
  actions.setActivityStatus("t", "a", "completed");
  expect(tripProgress(plan())).toMatchObject({
    activities: { visited: 1, total: 2, skipped: 1, pending: 0, percent: 50 },
    destinations: { visited: 0 },
  });
  expect(routeStops(plan(), 1).stops[0].status).toBe("completed");
  actions.setActivityStatus("t", "a", "planned");
  actions.setActivityStatus("t", "b", "planned");
  expect(activityProgress(plan().activities)).toMatchObject({ visited: 0, pending: 2, skipped: 0 });
  expect(batchSchema.parse({ items: buildPushItems(read()) }).items).toHaveLength(1);
  expect(trip.activities[1].status).toBe("skipped");
});

test("a return visit survives reordering and renaming but is removed with its destination", () => {
  const { actions, read, plan } = session();
  actions.toggleDestinationVisit("t", "gone");
  expect(read().outbox).toHaveLength(0);
  actions.toggleDestinationVisit("t", "back");
  const [out, back] = trip.destinations!;
  actions.updateTripMeta("t", { destination: "Harbor", destinations: [{ ...back, name: "Harbor" }, out] });
  expect(routeStops(plan(), "destinations").stops.map(s => s.status)).toEqual(["completed", "planned"]);
  expect(tripProgress(plan()).destinations).toEqual({ total: 2, visited: 1, percent: 50 });
  actions.toggleDestinationVisit("t", "back");
  expect(plan().visitedDestinationIds).toEqual([]);
  actions.toggleDestinationVisit("t", "back");
  actions.updateTripMeta("t", { destination: out.name, destinations: [out] });
  expect(plan().visitedDestinationIds).toEqual([]);
  expect(batchSchema.safeParse({ items: buildPushItems(read()) }).success).toBe(true);
});

test("moving an idea into a day and deleting the last activity recomputes progress", () => {
  const { actions, plan } = session();
  actions.updateActivity("t", "idea", { day: 1 });
  expect(activityProgress(plan().activities).percent).toBe(33);
  actions.deleteActivity("t", "b");
  actions.deleteActivity("t", "a");
  expect(activityProgress(plan().activities).percent).toBe(100);
  actions.deleteActivity("t", "idea");
  expect(activityProgress(plan().activities).percent).toBe(0);
});
