import { expect, test, vi } from "vitest";
import { destinationsFor, type TripActivity } from "@tripsee/shared";
import { durationFields, emptyRoute, routeFields, routeLabel } from "../src/core/destinationFields";
import { createActions, initialState } from "../src/state/usePersistedAppState";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

const activity: TripActivity = {
  id: "walk", title: "Walk", day: 2, category: "Activity", status: "planned", destinationId: "primary",
};

test("rename and reorder a legacy stop without changing the itinerary link", () => {
  const [original] = destinationsFor({ destination: "Paris, France" });
  const renamed = { ...original, name: " Paris " };
  const first = { id: "visit", name: "Lyon" };
  const route = routeFields([first, renamed, { id: "return", name: "Lyon" }]);
  if (typeof route === "string") throw new Error(route);
  expect(route.destination).toBe("Lyon");
  expect(route.destinations[1].id).toBe(activity.destinationId);
  expect(routeLabel(route)).toBe("Lyon → Paris → Lyon");
});

test("removing a destination clears only the link to an existing pinned activity", () => {
  let state = initialState;
  const actions = createActions(update => { state = update(state); });
  const pinned = { ...activity, location: "Garden entrance", lat: 48.8566, lng: 2.3522 };
  const first = { id: "primary", name: "Paris" };
  const second = { id: "second", name: "Lyon" };
  actions.addTrip({ name: "Weekend", destination: "Paris", destinations: [first, second],
    visibility: "private", travelers: 1, totalDays: 2, activities: [pinned] });
  const tripId = state.trips[0].id;
  actions.updateTripMeta(tripId, { destinations: [second], destination: second.name });
  expect(state.trips[0].activities[0]).toEqual({ ...pinned, destinationId: undefined });
});

test("blank and oversized routes cannot be saved", () => {
  expect(typeof routeFields(emptyRoute())).toBe("string");
  expect(typeof routeFields([{ id: "a", name: "x".repeat(201) }])).toBe("string");
  expect(typeof routeFields(Array.from({ length: 31 }, (_, n) => ({ id: String(n), name: "Goa" })))).toBe("string");
});

test("duration covers all scheduled days and media and derives inclusive calendar dates", () => {
  const trip = { startDate: "2028-02-28", activities: [activity], media: [] };
  expect(durationFields("2", trip)).toEqual({ totalDays: 2, endDate: "2028-02-29" });
  for (const input of ["", "1", "2.5", "366"]) expect(typeof durationFields(input, trip)).toBe("string");
  expect(typeof durationFields("2", { ...trip, media: [
    { id: "p", day: 3, type: "photo", createdAt: "2028-03-01T00:00:00Z" },
  ] })).toBe("string");
  expect(durationFields("365", { activities: [], media: [] })).toEqual({ totalDays: 365, endDate: undefined });
});
