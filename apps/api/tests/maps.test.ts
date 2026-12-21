import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startFixture } from "./fixture.js";
import { API_CONFIG, setAuthToken } from "../../mobile/src/api/config";
import { tripsApi } from "../../mobile/src/api/tripsApi";
import { requestRoute, searchPlaces } from "../../mobile/src/api/places";
import { routeStops } from "../../mobile/src/state/route";
import { setDestinationPin } from "../../mobile/src/core/destinationFields";
import type { Trip } from "@tripsee/shared";

const calls: URL[] = [];
const provider = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  calls.push(url);
  res.setHeader("Content-Type", "application/json");
  if (url.pathname === "/api/") {
    const features = url.searchParams.get("q") === "Station & Pier" ? [{
      properties: { name: "Station", city: "Geneva" },
      geometry: { type: "Point", coordinates: [6.14, 46.21] },
    }] : [];
    res.end(JSON.stringify({ features }));
  } else if (url.pathname.startsWith("/route/v1/driving/")) {
    res.end(JSON.stringify({ code: "Ok", routes: [{
      geometry: { type: "LineString", coordinates: [[6.14,46.21],[6.15,46.215],[6.16,46.22]] },
      legs: [{ distance: 2500.4, duration: 300.1 }],
    }] }));
  } else {
    res.end(JSON.stringify({ code: "NoRoute" }));
  }
});

let fixture: Awaited<ReturnType<typeof startFixture>>;
beforeAll(async () => {
  await new Promise<void>((resolve, reject) => provider.once("error", reject).listen(0, "127.0.0.1", resolve));
  const address = provider.address();
  if (!address || typeof address === "string") throw new Error("Missing port");
  const url = "http://127.0.0.1:" + address.port;
  fixture = await startFixture({ photon: url, driving: url, walking: url });
  API_CONFIG.baseUrl = await fixture.app.listen({ host: "127.0.0.1", port: 0 }) + "/v1";
  API_CONFIG.enabled = true;
}, 30000);
afterAll(async () => {
  await fixture?.close();
  provider.close();
});

test("mobile search, pin sync, route and private saved-place lookup use real HTTP", async () => {
  const password = randomUUID();
  const email = "pins@example.test";
  setAuthToken((await fixture.register(email, password, "Lee", "Prefer not to say", "+12025550123")).token);
  const result = await searchPlaces("Station & Pier");
  expect(result.source).toBe("photon");
  expect(result.places[0]).toEqual({ short: "Station", label: "Station, Geneva", lat: 46.21, lng: 6.14 });
  const first = setDestinationPin({ id: "s", name: "" }, result.places[0]);
  const second = { id: "p", name: "Private pier", lat: 46.22, lng: 6.16 };
  const now = new Date().toISOString();
  const data: Trip = {
    id: "trip", name: "Lake", destination: first.name, destinations: [first, second],
    visibility: "private", travelers: 1, createdAt: now, createdBy: "Lee", routeMode: "Road",
    activities: [{ id: "a", title: "Private swim", category: "Beach", destinationId: "p",
      lat: 46.221, lng: 6.16, status: "planned", day: 1 }],
    comments: [], members: [], likedBy: [], media: [], polls: [], tripExpenses: [],
  };
  const item = { id: "m", entity: "trip", op: "upsert", entityId: "trip", updatedAt: now, data } as const;
  expect((await tripsApi.pushMutations([item])).accepted).toEqual(["m"]);
  await tripsApi.logout();
  setAuthToken((await tripsApi.login(email, password)).token);
  const [saved] = (await tripsApi.pullChanges()).trips;
  expect(saved.routeMode).toBe("Road");
  const points = routeStops(saved, "destinations").stops.map(({ lat, lng }) => ({ lat, lng }));
  const plan = await requestRoute({ mode: "Road", points });
  expect(calls[calls.length - 1]?.pathname).toBe("/route/v1/driving/6.140000,46.210000;6.160000,46.220000");
  expect(plan).toMatchObject({ source: "osrm", meters: 2500, seconds: 300 });
  expect(plan.geometry[1]).toEqual({ lat: 46.215, lng: 6.15 });
  expect((await requestRoute({ mode: "Walking", points })).source).toBe("fallback");
  expect(calls[calls.length - 1]?.pathname).toContain("/walking/");
  const count = calls.length;
  expect((await requestRoute({ mode: "Train", points })).source).toBe("estimate");
  expect(calls.length).toBe(count);
  expect((await searchPlaces("Private")).places.map(p => p.short)).toEqual(["Private pier", "Private swim"]);
  for (const patch of [
    { destinations: [first, { ...second, lat: undefined }] },
    { activities: [{ ...data.activities[0], lng: undefined }] },
    { routeMode: "warp" },
  ]) {
    await expect(tripsApi.pushMutations([{ ...item, data: { ...data, ...patch } }])).rejects.toMatchObject({ status: 400 });
  }
  setAuthToken((await fixture.register("otherpins@example.test", password, "Lee", "Prefer not to say", "+12025550123")).token);
  expect((await searchPlaces("Private")).places).toEqual([]);
});

test("authentication and bounds are checked before contacting a provider", async () => {
  const before = calls.length;
  const post = { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" };
  expect((await fetch(API_CONFIG.baseUrl + "/routes/plan", post)).status).toBe(401);
  expect((await fetch(API_CONFIG.baseUrl + "/places/search?q=lake")).status).toBe(401);
  const session = await fixture.register("limits@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550123");
  const headers = { ...post.headers, Authorization: "Bearer " + session.token };
  const pin = { lat: 10, lng: 20 };
  for (const points of [[pin], [pin, { ...pin, lat: -91 }], Array(31).fill(pin)]) {
    const response = await fetch(API_CONFIG.baseUrl + "/routes/plan", {
      ...post, headers, body: JSON.stringify({ mode: "Road", points }),
    });
    expect(response.status).toBe(400);
  }
  expect((await fetch(API_CONFIG.baseUrl + "/places/search?q=x", { headers })).status).toBe(400);
  expect(calls.length).toBe(before);
});
