import { receivePlan } from "../src/state/sharedDraft";
import { afterEach, expect, test, vi } from "vitest";
import { setAuthToken } from "../src/api/config";
import { tripsApi } from "../src/api/tripsApi";
import { mergeAccount, reconcile } from "../src/state/reconcile";
import type { AppState, Mutation, Trip } from "../src/state/types";
import { buildPushItems, pushOutbox } from "../src/sync/syncService";
import { batchSchema } from "@tripsee/shared";

const now = new Date().toISOString();
const trip: Trip = {
  id: "first", name: "Lake trip", destination: "Geneva",
  createdBy: "Taylor", createdAt: now, visibility: "private", travelers: 1,
  members: [], likedBy: [], comments: [], media: [], activities: [], polls: [], tripExpenses: [],
};
const state: AppState = {
  user: { fullName: "Taylor", authMode: "email" },
  trips: [trip], outbox: [], itineraryItems: [], expenses: [], polls: [], liveActivities: [],
  mediaItems: [], qualityChecks: [],
  diagnostics: { theme: "", syncMode: "", buildFlavor: "", lastLocalSync: "" },
  preferences: { currency: "USD", publicProfile: false, pushNotifications: false },
};

function mutation(entityId: string, op: Mutation["op"]): Mutation {
  return { id: "m-" + entityId, entity: "trip", op, entityId, dedupeKey: "trip:" + entityId, createdAt: now };
}

afterEach(() => {
  vi.restoreAllMocks();
  setAuthToken(null);
});

test("remote edits and deletions cannot clobber pending writes or resurrect deleted trips", () => {
  const changes = { trips: [{ ...trip, id: "second" }], deletedTripIds: ["first"], serverTime: now };
  const pending = { ...state, outbox: [mutation("first", "upsert"), mutation("second", "delete")] };
  expect(reconcile(pending, changes).trips).toEqual([trip]);
  expect(reconcile(state, changes).trips.map(t => t.id)).toEqual(["second"]);
  const items = buildPushItems(pending);
  expect(batchSchema.parse(JSON.parse(JSON.stringify({ items }))).items).toHaveLength(2);
});

test("a queued profile survives login while unaffected preferences refresh", () => {
  const account = {
    userId: "account", user: { fullName: "Old", authMode: "email" as const },
    preferences: { ...state.preferences, currency: "EUR" as const },
  };
  const merged = mergeAccount({
    ...state, outbox: [{ ...mutation("me", "upsert"), entity: "user" }],
  }, account);
  expect(merged.user).toEqual(state.user);
  expect(merged.preferences).toEqual(account.preferences);
});

test("a session switch interrupts a multi-batch push before the next request", async () => {
  setAuthToken("original");
  const push = vi.spyOn(tripsApi, "pushMutations").mockImplementation(async items => {
    setAuthToken("different");
    return { accepted: items.map(i => i.id), rejected: [], serverTime: now };
  });
  const outbox = Array.from({ length: 41 }, (_, i) => mutation(String(i), "delete"));
  await expect(pushOutbox({ ...state, outbox })).rejects.toThrow("Session changed");
  expect(push).toHaveBeenCalledTimes(1);
});

test("stale responses require a fresh snapshot", async () => {
  setAuthToken("original");
  const item = mutation("first", "upsert");
  vi.spyOn(tripsApi, "pushMutations").mockResolvedValue({
    accepted: [], rejected: [{ id: item.id, reason: "stale" }], serverTime: now,
  });
  expect(await pushOutbox({ ...state, outbox: [item] })).toMatchObject({
    stale: true, acceptedMutationIds: [item.id],
  });
});

test("poll creation and voting coalesce into one valid trip mutation", async () => {
  vi.doMock("@react-native-async-storage/async-storage", () => ({ default: {} }));
  const { createActions } = await import("../src/state/usePersistedAppState");
  let current = state;
  const actions = createActions(update => { current = update(current); });
  actions.addTripPoll(trip.id, { title: "Beach?", type: "yesno", options: [] });
  const poll = current.trips[0].polls[0];
  actions.voteTripPoll(trip.id, poll.id, poll.options[0].id);
  const batch = batchSchema.parse({ items: buildPushItems(current) });
  expect(batch.items).toHaveLength(1);
  expect(current.trips[0].polls[0].options[0].voters).toEqual(["Taylor"]);
});

test("pending edits retain their base revision until replaced by a fresh pull", () => {
  const changes = { trips: [trip], deletedTripIds: [], serverTime: now,
    revisions: [{ id: trip.id, shareId: "shared", revision: 3 }] };
  const local = reconcile(state, changes);
  const pending = { ...local, outbox: [mutation(trip.id, "upsert")] };
  const next = reconcile(pending, { ...changes, revisions: [{ ...changes.revisions[0], revision: 4 }] });
  expect(next.trips[0].revision).toBe(3);
  expect(buildPushItems(next)[0]).toMatchObject({ baseRevision: 3 });
  expect(buildPushItems(next)[0].data).toEqual({ ...trip, members: [{ id: "owner", name: "Taylor", role: "admin" }] });
});

test("shared polling preserves conflicting drafts and clears them on downgrade or reload", () => {
  const original = receivePlan(undefined, { trip, revision: 1, role: "traveler", locked: false }, state, true);
  original.state.outbox.push(mutation(trip.id, "upsert"));
  const latest = { trip: { ...trip, name: "Updated" }, revision: 2, role: "admin" as const, locked: false };
  const conflict = receivePlan(original, latest, state, true);
  expect(conflict).toMatchObject({ stale: true, revision: 1, role: "admin" });
  expect(conflict.state.outbox).toHaveLength(1);
  const downgraded = receivePlan(conflict, { ...latest, role: "follower" }, state, true);
  expect(downgraded.state.outbox).toEqual([]);
  expect(downgraded.state.trips).toEqual([{ ...latest.trip, itineraryLocked: false }]);
  expect(receivePlan(conflict, latest, state, false)).toMatchObject({ revision: 2, state: { outbox: [] } });
  expect(state.outbox).toEqual([]);
});

test("a live lock replaces the shared draft and its metadata never enters owner uploads", () => {
  const view = { trip, revision: 1, role: "traveler" as const, locked: false };
  const draft = receivePlan(undefined, view, state, true);
  draft.state.outbox.push(mutation(trip.id, "upsert"));
  draft.state.trips[0].name = "Unsaved";
  const locked = receivePlan(draft, { ...view, revision: 2, locked: true }, state, true);
  expect(locked).toMatchObject({ editsDiscarded: true, state: { outbox: [], trips: [{ name: trip.name, itineraryLocked: true }] } });
  const unlocked = receivePlan(locked, { ...view, revision: 3 }, state, true);
  expect(unlocked).toMatchObject({ revision: 3, state: { trips: [{ itineraryLocked: false }] } });

  const synced = reconcile(state, { trips: [trip], deletedTripIds: [], serverTime: now,
    revisions: [{ id: trip.id, shareId: "shared", revision: 2, itineraryLocked: true }] });
  expect(synced.trips[0].itineraryLocked).toBe(true);
  expect(buildPushItems({ ...synced, outbox: [mutation(trip.id, "upsert")] })[0].data).not.toHaveProperty("itineraryLocked");
});
