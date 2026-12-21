import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { OfflineSnapshot, OfflineTrip } from "@tripsee/shared";
import { API_CONFIG, setAuthToken } from "../src/api/config";
import { apiFetch, observeSession } from "../src/api/client";
import { defaultOfflineTrip, eligibleTrips, readOffline, saveOffline, clearOffline } from "../src/offline/cache";

const disk = vi.hoisted(() => ({ data: undefined as Uint8Array | undefined }));
vi.mock("expo-crypto", () => ({ getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)) }));
vi.mock("expo-file-system", () => ({
  Paths: { cache: "cache" },
  File: class {
    get exists() { return !!disk.data; }
    bytesSync() { return disk.data; }
    write(bytes: Uint8Array) { disk.data = bytes; }
    delete() { disk.data = undefined; }
  },
}));

const userId = "2f15659c-48c3-4b2b-85e6-d096f030bdd4";
const shareId = "f59990d6-5142-43bd-9108-33ab25a565f8";
const identity = { baseUrl: "https://tripsee.test/v1", userId, offlineKey: "ae".repeat(32) };
const item: OfflineTrip = {
  shareId, role: "traveler", members: [{ userId, role: "traveler", name: "Lee" }],
  trip: {
    id: shareId, name: "Confidential trip", destination: "Zürich", travelers: 2, createdBy: "Lee",
    startDate: "2028-02-28", endDate: "2028-02-29", totalDays: 2, createdAt: "2028-02-24T12:00:00.000Z",
    activities: [], comments: [], members: [], media: [], polls: [], tripExpenses: [], likedBy: [], visibility: "private",
  },
  board: { polls: [], canCreate: true },
  ledger: { actorId: userId, role: "traveler", revision: 0, participants: [], entries: [], budgetMinor: null,
    currency: "USD", summary: { totalMinor: 0, balances: [], settlements: [] } },
};
const snapshot: OfflineSnapshot = {
  userId, savedAt: "2028-02-28T01:00:00.000Z", expiresAt: "2028-03-02T00:00:00.000Z", trips: [item],
};
const original = { ...API_CONFIG };

beforeEach(() => {
  Object.assign(API_CONFIG, { enabled: true, baseUrl: identity.baseUrl });
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2028, 1, 28, 15));
});

afterEach(() => {
  clearOffline();
  setAuthToken(null);
  Object.assign(API_CONFIG, original);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("the encrypted file survives a restart and is scoped to a single sign-in, account and API", () => {
  saveOffline(identity, snapshot);
  expect(new TextDecoder().decode(disk.data)).not.toContain(item.trip.name);
  expect(readOffline({ ...identity })).toEqual(snapshot);
  expect(readOffline({ ...identity, offlineKey: "11".repeat(32) })).toBeUndefined();
  expect(readOffline({ ...identity, userId: shareId })).toBeUndefined();
  API_CONFIG.baseUrl = "https://another.test/v1";
  expect(readOffline({ ...identity, baseUrl: API_CONFIG.baseUrl })).toBeUndefined();
});

test("date boundaries follow local midnight and expired sessions cannot open saved data", () => {
  for (const [day, length] of [[27, 0], [28, 1], [29, 1], [30, 0]]) {
    expect(eligibleTrips(snapshot, userId, new Date(2028, 1, day, 23, 59))).toHaveLength(length);
  }
  saveOffline(identity, snapshot);
  vi.setSystemTime(new Date(2028, 2, 1));
  expect(readOffline(identity)).toBeUndefined();
  expect(eligibleTrips({ ...snapshot, expiresAt: snapshot.savedAt }, userId, new Date(2028, 1, 29))).toEqual([]);
});

test("offline defaults to the most recently started owner or admin trip", () => {
  function asRole(role: OfflineTrip["role"], id: string, startDate: string): OfflineTrip {
    return { ...item, shareId: id, role, trip: { ...item.trip, startDate },
      members: [{ userId, name: "Lee", role }], ledger: { ...item.ledger, role } };
  }
  const admin = asRole("admin", "admin", "2028-02-28");
  const owner = asRole("owner", "owner", "2028-02-27");
  const futureOwner = asRole("owner", "future", "2028-02-29");
  const cached = { ...snapshot, trips: [item, owner, admin, futureOwner] };
  const live = eligibleTrips(cached, userId, new Date(2028, 1, 28));
  expect(live.map(trip => trip.shareId)).toEqual([shareId, owner.shareId, admin.shareId]);
  expect(defaultOfflineTrip(live)).toBe(admin);
  const sameStart = asRole("owner", "same-start", "2028-02-28");
  expect(defaultOfflineTrip([admin, sameStart])).toBe(sameStart);
  expect(defaultOfflineTrip([item])).toBeUndefined();
});

test("a role change, missing member, undated trip or authoritative empty refresh removes access", () => {
  for (const next of [
    { ...item, members: [] },
    { ...item, members: [{ userId, name: "Lee", role: "follower" as const }] },
    { ...item, trip: { ...item.trip, endDate: undefined } },
  ]) expect(eligibleTrips({ ...snapshot, trips: [next] }, userId, new Date())).toEqual([]);
  saveOffline(identity, snapshot);
  saveOffline(identity, { ...snapshot, trips: [] });
  expect(disk.data).toBeUndefined();
});

test("a partial file or logout cannot reopen the cache", () => {
  saveOffline(identity, snapshot);
  disk.data = disk.data!.slice(0, 30);
  expect(readOffline(identity)).toBeUndefined();
  saveOffline(identity, snapshot);
  clearOffline();
  expect(readOffline(identity)).toBeUndefined();
});

test("transport loss is reported only to the active session, never after switching accounts", async () => {
  const listener = vi.fn();
  const stop = observeSession(listener);
  try {
    setAuthToken("first");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Disconnected"); }));
    await expect(apiFetch("/sync/changes")).rejects.toThrow("Disconnected");
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 0 }));
    const late = apiFetch("/sharing/inbox");
    setAuthToken("second");
    await expect(late).rejects.toThrow("Disconnected");
    expect(listener).toHaveBeenCalledTimes(1);
  } finally { stop(); }
});
