import { afterEach, expect, test, vi } from "vitest";
import { estimateRoute, estimateLeg, planRequest, searchLocalPlaces, type Trip } from "@tripsee/shared";
import { formatLeg, routeStops } from "../src/state/route";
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
