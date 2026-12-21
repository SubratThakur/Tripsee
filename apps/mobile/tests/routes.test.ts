import { afterEach, expect, test, vi } from "vitest";
import { estimateRoute, estimateLeg, planRequest, searchLocalPlaces, type Trip } from "@tripsee/shared";
import { formatLeg, groupPins, mapStops, pinDayLabel, pinKey, routeStops } from "../src/state/route";
import { searchPlaces, requestRoute } from "../src/api/places";
import { API_CONFIG } from "../src/api/config";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const origin = { lat: 0, lng: 0 };
const east = { lat: 0, lng: 1 };
const points = [origin, east, origin];

test("ordered route preserves return visits and sums leg distances, including at the dateline", () => {
  const plan = estimateRoute({ points, mode: "Train" });
  expect(plan.legs).toHaveLength(2);
  expect(plan.meters).toBe(222390);
  expect(plan.seconds).toBe(plan.legs[0].seconds * 2);
  expect(plan.geometry).toEqual(points);
  expect(estimateLeg({ lat: 0, lng: 179.5 }, { lat: 0, lng: -179.5 }, "Road").meters).toBe(111195);
  expect(estimateLeg(east, east, "Walking")).toEqual({ meters: 0, seconds: 0 });
  expect(formatLeg({ meters: 13500, seconds: 3900 })).toBe("13.5 km · 1 h 5 min");
});

test("route scopes keep activity order, exclude unscheduled ideas and count missing pins", () => {
  const event = { title: "Walk", status: "planned", category: "Activity", day: 1 } as const;
  const trip: Trip = {
    name: "Test", id: "one", travelers: 2, destination: "First", visibility: "private",
    destinations: [{ id: "first", name: "First", ...origin }, { id: "next", name: "Second" }],
    activities: [
      { ...event, id: "day2", day: 2, ...east },
      { ...event, id: "idea", day: 0, ...origin },
      { ...event, id: "a", startTime: "16:00", ...east },
      { ...event, id: "b", startTime: "09:00", ...origin },
      { ...event, id: "c" },
    ],
    createdBy: "Lee", createdAt: new Date().toISOString(), likedBy: [], members: [], comments: [], polls: [], tripExpenses: [], media: [],
  };
  expect(routeStops(trip, "destinations")).toMatchObject({ missing: 1, stops: [{ title: "First", ...origin }] });
  expect(routeStops(trip, "activities").stops.map(stop => stop.id)).toEqual(["a","b","day2"]);
  expect(routeStops(trip, 1).stops.map(stop => stop.id)).toEqual(["a","b"]);
  expect(routeStops(trip, 2).missing).toBe(0);
});

test("all pins includes destinations and ideas without changing the scheduled route", () => {
  const event = { title: "Visit", status: "planned", category: "Activity", day: 1 } as const;
  const trip: Trip = {
    name: "Test", id: "one", travelers: 2, destination: "First", visibility: "private",
    destinations: [{ id: "same", name: "First", lat: 0, lng: 3 }, { id: "other", name: "Other", ...east }],
    activities: [
      { ...event, id: "day2", day: 2, ...east },
      { ...event, id: "idea", day: 0, lat: 1, lng: 2 },
      { ...event, id: "same", ...origin },
      { ...event, id: "missing" },
    ],
    createdBy: "Lee", createdAt: new Date().toISOString(), likedBy: [], members: [], comments: [], polls: [], tripExpenses: [], media: [],
  };
  const { stops, pins } = mapStops(trip, "all");
  expect(pins.map(pinKey)).toEqual(["activity-same", "activity-day2", "destination-same", "destination-other", "activity-idea"]);
  expect(groupPins(pins).map(({ count, number }) => [number, count])).toEqual([[1, 1], [2, 2], [3, 1], [5, 1]]);
  expect(groupPins(pins).map(pin => pin.label)).toEqual(["Day 1", "Day 2", "No day", "No day"]);
  expect(groupPins(mapStops(trip, "destinations").pins).map(pin => pin.label)).toEqual(["No day", "Day 2"]);
  const linked = { ...trip, activities: [
    { ...event, id: "stay", day: 4, destinationId: "same" },
    { ...event, id: "dinner", day: 3, destinationId: "same", ...east },
    { ...event, id: "idea", day: 0, destinationId: "same", ...east },
  ] };
  expect(groupPins(mapStops(linked, "destinations").pins).map(pin => pin.label)).toEqual(["Days 3–4", "No day"]);
  expect(groupPins(mapStops(linked, 3).pins).map(pin => pin.label)).toEqual(["Day 3"]);
  expect(stops.map(pinKey)).toEqual(["activity-same", "activity-day2"]);
  expect(mapStops(trip, 1).pins.map(pinKey)).toEqual(["activity-same"]);
  expect(mapStops(trip, "activities").missing).toBe(1);
  const destinations = mapStops(trip, "destinations");
  expect(destinations.pins.map(pinKey)).toEqual(["destination-same", "destination-other"]);
  const oneActivity = mapStops({ ...trip, activities: trip.activities.slice(0, 1) }, "all");
  expect(oneActivity.stops).toEqual(destinations.stops);
  expect(oneActivity.pins.map(pinKey)).toContain("activity-day2");
  expect(mapStops({ ...trip, activities: [], destinations: [] }, "all").pins).toEqual([]);
});

test("a shared marker shows unique visit days in order and keeps the full list for its callout", () => {
  const stop = { ...origin, title: "Park", status: "planned" as const };
  const pins = [5, 1, 2, 1, 0].map((day, i) => ({ ...stop, id: String(i), day }));
  expect(groupPins(pins)).toMatchObject([{ count: 5, label: "Days 1–2, 5" }]);
  expect(pinDayLabel(new Set([12, 10, 22, 365]))).toEqual({
    label: "Day 10 +3", fullLabel: "Days 10, 12, 22, 365",
  });
});

test("demo lookup and planning use no network, and connected search falls back to the catalog", async () => {
  const fetch = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetch);
  const enabled = API_CONFIG.enabled;
  try {
    API_CONFIG.enabled = false;
    expect((await searchPlaces("Paris")).places[0].short).toBe("Paris");
    expect((await requestRoute({ points, mode: "Walking" })).source).toBe("estimate");
    API_CONFIG.enabled = true;
    await searchPlaces("0, 0");
    expect(fetch).not.toHaveBeenCalled();
    expect((await searchPlaces("Paris")).source).toBe("fallback");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(planRequest.safeParse({ points, mode: "Teleport" }).success).toBe(false);
  } finally {
    API_CONFIG.enabled = enabled;
  }
});

test("place suggestions match prefixes, a typo and accents while preserving coordinate validation", () => {
  expect(searchLocalPlaces("kan")[0]?.short).toBe("Kandy");
  expect(searchLocalPlaces("k adn")).toEqual([]);
  expect(searchLocalPlaces("kadny")[0]?.short).toBe("Kandy");
  expect(searchLocalPlaces("bentto")[0]?.short).toBe("Bentota");
  const saved = { short: "Zürich café", label: "Zürich café, Switzerland", lat: 47.38, lng: 8.54 };
  expect(searchLocalPlaces("Zurich ca", [saved, saved])).toEqual([saved]);
  expect(searchLocalPlaces("91, -181", [saved])).toEqual([]);
});
