import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import type { Trip } from "@tripsee/shared";
import { startFixture } from "./fixture.js";
import { API_CONFIG, setAuthToken } from "../../mobile/src/api/config";
import { apiFetch } from "../../mobile/src/api/client";
import { tripsApi, type SyncItem } from "../../mobile/src/api/tripsApi";
import { sharingApi, parseInviteToken } from "../../mobile/src/api/sharing";
import { buildPushItems } from "../../mobile/src/sync/syncService";
import { reconcile } from "../../mobile/src/state/reconcile";
import type { AppState } from "../../mobile/src/state/types";

test("only explicit TripSee invitation links and raw codes are recognized", () => {
  const token = "ba".repeat(32);
  expect(parseInviteToken(" tripsee://join/" + token)).toBe(token);
  expect(parseInviteToken(token)).toBe(token);
  for (const input of ["https://other.test/" + token, token + "?admin", token.slice(1), "tripsee://open/" + token]) {
    expect(parseInviteToken(input)).toBeUndefined();
  }
});

test("mobile collaboration protects private data and detects conflicting writes across both sync paths", async () => {
  const fixture = await startFixture();
  try {
    API_CONFIG.baseUrl = await fixture.app.listen({ host: "127.0.0.1", port: 0 }) + "/v1";
    API_CONFIG.enabled = true;
    const owner = await fixture.register("organizer@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550123");
    const member = await fixture.register("member@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550123");
    const now = new Date().toISOString();
    const trip: Trip = {
      id: "plan", name: "Spring", destination: "Goa", visibility: "private", travelers: 2,
      createdBy: "Lee", createdAt: now, likedBy: [], comments: [], budget: "secret",
      members: [{ id: member.userId, name: "Lee", role: "admin", contact: "secret" }],
      startDate: "2028-02-28", endDate: "2028-02-28", totalDays: 1,
      activities: [{ id: "a", title: "Walk", category: "Activity", day: 1, status: "planned",
        notes: "Sunset", details: { bookingRef: "secret" } }],
      polls: [], tripExpenses: [], media: [{ id: "m", day: 1, type: "photo", uri: "file://secret", createdAt: now }],
    };
    const edit: SyncItem = { id: "m", op: "upsert", entity: "trip", entityId: trip.id, updatedAt: now, data: trip };
    setAuthToken(owner.token);
    await tripsApi.pushMutations([edit]);
    const { shareId, revision } = (await tripsApi.pullChanges()).revisions![0];
    const invite = await sharingApi.invite(shareId, { email: "member@example.test", role: "follower" });
    setAuthToken(member.token);
    await expect(sharingApi.view(shareId)).rejects.toMatchObject({ status: 403 });
    expect((await sharingApi.inbox()).invitations[0].id).toBe(invite.id);
    await sharingApi.accept({ id: invite.id });
    expect((await tripsApi.pullChanges()).trips).toEqual([]);
    expect((await sharingApi.access(shareId)).role).toBe("follower");
    const view = await sharingApi.view(shareId);
    expect(JSON.stringify(view)).not.toContain("secret");
    expect(view.trip.activities[0].notes).toBe("Sunset");
    await expect(sharingApi.save(shareId, revision, view.trip)).rejects.toMatchObject({ status: 403 });
    setAuthToken(owner.token);
    await sharingApi.changeRole(shareId, member.userId, "traveler");
    setAuthToken(member.token);
    await expect(apiFetch("/sharing/" + shareId + "/itinerary", { method: "PUT",
      body: { revision, activities: [], budget: "changed" } })).rejects.toMatchObject({ status: 400 });
    await expect(sharingApi.save(shareId, revision, trip)).rejects.toMatchObject({ status: 400 });
    const updated = { ...view.trip, totalDays: 2, activities: [{ ...view.trip.activities[0], day: 2 }] };
    const race = await Promise.allSettled([sharingApi.save(shareId, revision, updated), sharingApi.save(shareId, revision, updated)]);
    expect(race.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(race.find(result => result.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const after = await sharingApi.view(shareId);
    expect(after.trip.endDate).toBe("2028-02-29");
    setAuthToken(owner.token);
    const later = new Date(Date.now() + 1000).toISOString();
    expect((await tripsApi.pushMutations([{ ...edit, updatedAt: later, baseRevision: revision }])).accepted).toEqual([]);
    const pulled = await tripsApi.pullChanges();
    expect(pulled.trips[0].activities[0]).toMatchObject({ day: 2, details: { bookingRef: "secret" } });
    expect(pulled.trips[0].budget).toBe("secret");
    const local = reconcile({ outbox: [], trips: [] } as unknown as AppState, pulled);
    local.trips[0].updatedAt = later;
    local.outbox.push({ id: "new", entityId: trip.id, entity: "trip", op: "upsert", createdAt: later, dedupeKey: "trip:plan" });
    const batch = buildPushItems(local);
    expect(batch[0].baseRevision).toBe(after.revision);
    expect(batch[0].data).not.toHaveProperty("shareId");
    expect((await tripsApi.pushMutations(batch)).accepted).toEqual(["new"]);
    const link = await sharingApi.invite(shareId, { role: "traveler" });
    setAuthToken(member.token);
    await expect(sharingApi.save(shareId, after.revision, updated)).rejects.toMatchObject({ status: 409 });
    setAuthToken(owner.token);
    await tripsApi.pushMutations([{ ...edit, data: undefined, op: "delete", updatedAt: later }]);
    setAuthToken(member.token);
    await expect(sharingApi.view(shareId)).rejects.toMatchObject({ status: 404 });
    setAuthToken(owner.token);
    await tripsApi.pushMutations([{ ...batch[0], updatedAt: new Date(Date.parse(later) + 1).toISOString(), data: trip }]);
    setAuthToken(member.token);
    await expect(sharingApi.view(shareId)).rejects.toMatchObject({ status: 403 });
    await expect(sharingApi.accept({ token: link.token })).rejects.toMatchObject({ status: 404 });
  } finally {
    setAuthToken(null);
    await fixture.close();
  }
}, 30000);

test("owners and admins can lock the plan and both write paths enforce the lock", async () => {
  const fixture = await startFixture();
  try {
    API_CONFIG.baseUrl = await fixture.app.listen({ host: "127.0.0.1", port: 0 }) + "/v1";
    API_CONFIG.enabled = true;
    const owner = await fixture.register("lock-owner@example.test", randomUUID(), "Taylor", "Prefer not to say", "+12025550123");
    const member = await fixture.register("lock-member@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550124");
    const now = new Date().toISOString();
    const trip: Trip = {
      id: "lock-plan", name: "Beach trip", destination: "Goa", visibility: "private", travelers: 2,
      createdBy: "Taylor", createdAt: now, likedBy: [], comments: [], members: [], totalDays: 2,
      activities: [{ id: "beach", title: "Beach", category: "Beach", day: 1, status: "planned" }],
      polls: [], tripExpenses: [], media: [],
    };
    const edit: SyncItem = { id: "m", op: "upsert", entity: "trip", entityId: trip.id, updatedAt: now, data: trip };
    setAuthToken(owner.token);
    expect((await tripsApi.pushMutations([edit])).accepted).toEqual(["m"]);
    const { shareId, revision } = (await tripsApi.pullChanges()).revisions![0];
    const invite = await sharingApi.invite(shareId, { role: "traveler" });
    setAuthToken(member.token);
    await sharingApi.accept({ token: invite.token });
    await expect(sharingApi.setItineraryLock(shareId, true)).rejects.toMatchObject({ status: 403 });
    expect((await sharingApi.view(shareId)).locked).toBe(false);

    setAuthToken(owner.token);
    await sharingApi.changeRole(shareId, member.userId, "admin");
    setAuthToken(member.token);
    const locked = await sharingApi.setItineraryLock(shareId, true);
    expect(locked).toMatchObject({ locked: true, revision: revision + 1 });
    expect((await sharingApi.setItineraryLock(shareId, true)).revision).toBe(locked.revision);
    await expect(sharingApi.save(shareId, locked.revision, { ...locked.trip, activities: [] }))
      .rejects.toMatchObject({ status: 409, body: { error: { code: "ITINERARY_LOCKED" } } });

    setAuthToken(owner.token);
    const pulled = await tripsApi.pullChanges();
    expect(pulled.revisions![0]).toMatchObject({ itineraryLocked: true, revision: locked.revision });
    expect((await sharingApi.view(shareId)).locked).toBe(true);
    await expect(sharingApi.save(shareId, locked.revision, { ...locked.trip, activities: [] }))
      .rejects.toMatchObject({ status: 409 });
    const updatedAt = new Date(Date.now() + 1000).toISOString();
    const ownerEdit = { ...edit, baseRevision: locked.revision, updatedAt };
    for (const data of [
      { ...trip, activities: [] },
      { ...trip, startDate: "2028-02-28", endDate: "2028-02-29" },
      { ...trip, media: [{ id: "note", day: 3, type: "note", createdAt: now }] },
    ]) {
      expect((await tripsApi.pushMutations([{ ...ownerEdit, data }])).accepted).toEqual([]);
    }
    expect((await tripsApi.pushMutations([{
      ...ownerEdit, data: { ...trip, name: "Renamed", media: [{ id: "note", day: 2, type: "note", createdAt: now }] },
    }])).accepted).toEqual(["m"]);
    const unlocked = await sharingApi.setItineraryLock(shareId, false);
    expect(unlocked).toMatchObject({ locked: false, revision: locked.revision + 2, trip: { name: "Renamed" } });
    expect((await tripsApi.pushMutations([{ ...ownerEdit, data: { ...trip, activities: [] } }])).accepted).toEqual([]);

    setAuthToken(member.token);
    const edited = await sharingApi.save(shareId, unlocked.revision, { ...unlocked.trip, activities: [] });
    expect(edited.trip.activities).toEqual([]);
  } finally {
    setAuthToken(null);
    await fixture.close();
  }
}, 30000);
