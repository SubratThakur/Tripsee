import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { startFixture } from "./fixture.js";
import { API_CONFIG, setAuthToken } from "../../mobile/src/api/config";
import { tripsApi, type SyncItem } from "../../mobile/src/api/tripsApi";
import type { Trip } from "@tripsee/shared";

import type { AppState } from "../../mobile/src/state/types";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

let fixture: Awaited<ReturnType<typeof startFixture>>;
beforeAll(async () => {
  fixture = await startFixture();
  const url = await fixture.app.listen({ host: "127.0.0.1", port: 0 });
  API_CONFIG.baseUrl = url + "/v1";
  API_CONFIG.enabled = true;
}, 30000);
afterAll(async () => { await fixture?.close(); });

const password = randomUUID();
const email = "owner@example.test";
const now = new Date().toISOString();
const trip: Trip = {
  id: "t", name: "Weekend", destination: "Goa", visibility: "private", travelers: 2,
  createdBy: "Lee", createdAt: now, likedBy: [], comments: [], members: [],
  activities: [{ id: "a", title: "Walk", category: "Beach", day: 1, status: "planned" }],
  polls: [], tripExpenses: [], media: [],
};
const edit: SyncItem = { id: "m", entity: "trip", op: "upsert", entityId: trip.id, updatedAt: now, data: trip };

test("auth rejects invalid credentials, duplicates and revoked tokens", async () => {
  setAuthToken(null);
  await expect(tripsApi.me()).rejects.toMatchObject({ status: 401 });
  await expect(tripsApi.register(email, "short", "Lee", "Prefer not to say", "000000")).rejects.toMatchObject({ status: 400 });
  const session = await fixture.register(email, password, "Lee", "Prefer not to say");
  expect(session.user.phone).toBeUndefined();
  await expect(fixture.register(email.toUpperCase(), password, "Lee", "Prefer not to say", "+12025550123")).rejects.toMatchObject({ status: 409 });
  await expect(tripsApi.login(email, randomUUID())).rejects.toMatchObject({ status: 401 });
  setAuthToken(session.token);
  expect(await tripsApi.me()).toEqual({ userId: session.userId, user: session.user, preferences: session.preferences });
  await tripsApi.logout();
  await expect(tripsApi.pullChanges()).rejects.toMatchObject({ status: 401 });
});

test("mobile client syncs profile, preferences and itinerary, scoped by account", async () => {
  const first = await fixture.register("first@example.test", password, "Lee", "Prefer not to say", "+12025550123");
  setAuthToken(first.token);
  const profile: SyncItem = { ...edit, id: "p", entity: "user", entityId: "me", data: { ...first.user, fullName: "Sam" } };
  const prefs: SyncItem = { ...profile, id: "c", entity: "preferences", data: { ...first.preferences, currency: "EUR" } };
  await expect(tripsApi.pushMutations([profile, { ...edit, data: { ...trip, travelers: 0 } }])).rejects.toMatchObject({ status: 400 });
  expect((await tripsApi.me()).user.fullName).toBe("Lee");
  expect((await tripsApi.pushMutations([profile, prefs, edit])).accepted).toEqual(["p","c","m"]);
  const other = await fixture.register("second@example.test", password, "Sam", "Prefer not to say", "+12025550123");
  setAuthToken(other.token);
  expect((await tripsApi.pullChanges()).trips).toEqual([]);
  await tripsApi.pushMutations([{ ...edit, data: { ...trip, name: "Other" } }]);
  const again = await tripsApi.login("first@example.test", password);
  expect(again).toMatchObject({ user: { fullName: "Sam" }, preferences: { currency: "EUR" } });
  setAuthToken(again.token);
  expect((await tripsApi.pullChanges()).trips).toEqual([{ ...trip, updatedAt: now }]);
});

test("concurrent edits converge and stale retries cannot resurrect a trip", async () => {
  setAuthToken((await fixture.register("race@example.test", password, "Lee", "Prefer not to say", "+12025550123")).token);
  const later = new Date(Date.parse(now) + 1000).toISOString();
  const newer = { ...edit, updatedAt: later, data: { ...trip, name: "New" } };
  await Promise.all([tripsApi.pushMutations([newer]), tripsApi.pushMutations([edit])]);
  expect((await tripsApi.pullChanges()).trips[0].name).toBe("New");
  await tripsApi.pushMutations([{ ...edit, updatedAt: later, op: "delete", data: undefined }]);
  expect((await tripsApi.pushMutations([newer])).rejected).toEqual([{ id: "m", reason: "stale" }]);
  expect(await tripsApi.pullChanges()).toMatchObject({ trips: [], deletedTripIds: ["t"] });
});

test("readiness and published API contract are available without credentials", async () => {
  const health = await fixture.app.inject({ method: "GET", url: "/health" });
  expect(health.json()).toEqual({ ok: true });
  const spec = await fixture.app.inject({ method: "GET", url: "/openapi.json" });
  expect(spec.json()).toMatchObject({
    openapi: "3.1.0",
    paths: { "/v1/sync/mutations": { post: { security: [{ bearer: [] }], requestBody: { required: true } } } },
  });
});

test("invalid nested fields and duplicate edits fail validation", async () => {
  setAuthToken((await fixture.register("validation@example.test", password, "Lee", "Prefer not to say", "+12025550123")).token);
  for (const items of [
    [edit, edit],
    [{ ...edit, entityId: "different" }],
    [{ ...edit, data: { ...trip, activities: [{ ...trip.activities[0], lat: 91 }] } }],
    [{ ...edit, updatedAt: "2099-12-01T00:00:00.000Z" }],
  ]) {
    await expect(tripsApi.pushMutations(items)).rejects.toMatchObject({ status: 400 });
  }
  expect((await tripsApi.pullChanges()).trips).toEqual([]);
});

test("mobile edits survive push, fresh login, rescheduling and deletion in PostgreSQL", async () => {
  const { createActions } = await import("../../mobile/src/state/usePersistedAppState");
  const { pushOutbox } = await import("../../mobile/src/sync/syncService");
  const session = await fixture.register("planner@example.test", password, "Planner", "Prefer not to say", "+12025550123");
  setAuthToken(session.token);
  const empty: AppState = {
    user: session.user, preferences: session.preferences, trips: [], outbox: [],
    itineraryItems: [], polls: [], expenses: [], liveActivities: [], mediaItems: [], qualityChecks: [],
    diagnostics: { theme: "", syncMode: "", buildFlavor: "", lastLocalSync: "" },
  };
  let local = empty;
  const actions = createActions(update => { local = update(local); });
  async function syncAndReload() {
    expect(local.outbox).toHaveLength(1);
    const receipt = await pushOutbox(local);
    expect(receipt.acceptedMutationIds).toEqual([local.outbox[0].id]);
    expect(receipt.stale).toBe(false);
    actions.markSynced(receipt.acceptedMutationIds);
    local = empty;
    actions.applyPulledTrips(await tripsApi.pullChanges());
    return local.trips[0];
  }

  const goa = { id: "west", name: "Goa" };
  const kochi = { id: "south", name: "Kochi" };
  actions.addTrip({
    name: "Coast", destination: goa.name, destinations: [goa, kochi],
    startDate: "2028-02-28", endDate: "2028-02-28", totalDays: 1,
    travelers: 2, visibility: "private",
  });
  const id = local.trips[0].id;
  actions.extendTrip(id);
  actions.addActivity(id, {
    title: "Swim", day: 1, category: "Beach", destinationId: goa.id,
    startTime: "09:00", endTime: "10:00", durationMinutes: 60, confirmation: "tentative",
  });
  actions.addActivity(id, { title: "Market", day: 1, category: "Shopping", destinationId: goa.id });
  actions.addActivity(id, { title: "Fort", day: 0, category: "Museum", destinationId: kochi.id });
  const [swim, market, fort] = local.trips[0].activities;
  actions.moveActivity(id, market.id, "up");
  const first = await syncAndReload();
  expect(first.endDate).toBe("2028-02-29");
  expect(first.activities.map(a => a.id)).toEqual([market.id, swim.id, fort.id]);

  await tripsApi.logout();
  setAuthToken((await tripsApi.login("planner@example.test", password)).token);
  local = empty;
  actions.applyPulledTrips(await tripsApi.pullChanges());
  expect(local.trips[0]).toEqual(first);
  actions.updateTripMeta(id, { destination: "Cochin", destinations: [{ ...kochi, name: "Cochin" }, goa] });
  actions.updateActivity(id, fort.id, { day: 2, confirmation: "confirmed", transport: "Road", travelMinutes: 20 });
  actions.updateActivity(id, swim.id, { day: 2, notes: "Pack towel" });
  actions.setActivityStatus(id, fort.id, "completed");
  actions.deleteActivity(id, market.id);
  const saved = await syncAndReload();
  expect(saved.destinations?.map(stop => stop.id)).toEqual(["south", "west"]);
  expect(saved.activities).toMatchObject([
    { id: fort.id, destinationId: "south", day: 2, status: "completed", confirmation: "confirmed", travelMinutes: 20 },
    { id: swim.id, destinationId: "west", day: 2, notes: "Pack towel", durationMinutes: 60 },
  ]);
  actions.deleteTrip(id);
  await syncAndReload();
  expect(local.trips).toEqual([]);
  expect((await tripsApi.pullChanges()).deletedTripIds).toContain(id);
});

test("invalid routes and activity references cannot corrupt an upgraded legacy trip", async () => {
  setAuthToken((await fixture.register("route@example.test", password, "Lee", "Prefer not to say", "+12025550123")).token);
  await tripsApi.pushMutations([edit]);
  const first = { id: "primary", name: "Goa" };
  const second = { id: "south", name: "Kochi" };
  const stop = { ...trip.activities[0], destinationId: "south", confirmation: "confirmed" as const };
  const upgraded = { ...trip, totalDays: 2, destinations: [first, second], activities: [stop] };
  const push = (data: unknown) => tripsApi.pushMutations([{ ...edit, data }]);
  expect((await push(upgraded)).accepted).toEqual(["m"]);
  for (const invalid of [
    { destinations: [] }, { destinations: [second, first] }, { destinations: [first] },
    { destinations: [first, second, second] }, { destinations: [first, { ...second, name: " " }] },
    { activities: [stop, stop] }, { startDate: "2028-06-01", endDate: "2028-06-03" },
    ...[{ day: 3 }, { day: -1 }, { startTime: "25:29" }, { confirmation: "maybe" },
      { durationMinutes: 0 }, { travelMinutes: -1 }, { destinationId: "elsewhere" }]
      .map(patch => ({ activities: [{ ...stop, ...patch }] })),
  ]) {
    await expect(push({ ...upgraded, ...invalid })).rejects.toMatchObject({ status: 400 });
  }
  const legacyRetry = { ...edit, updatedAt: new Date(Date.now() + 1000).toISOString() };
  expect((await tripsApi.pushMutations([legacyRetry])).rejected).toEqual([{ id: "m", reason: "stale" }]);
  expect((await tripsApi.pullChanges()).trips).toEqual([{ ...upgraded, updatedAt: now }]);
});
