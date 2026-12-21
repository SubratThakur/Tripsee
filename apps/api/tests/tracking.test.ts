import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Trip } from "@tripsee/shared";
import { API_CONFIG, setAuthToken } from "../../mobile/src/api/config";
import { apiFetch } from "../../mobile/src/api/client";
import { sharingApi } from "../../mobile/src/api/sharing";
import { tripsApi } from "../../mobile/src/api/tripsApi";
import { startFixture } from "./fixture.js";

let fixture: Awaited<ReturnType<typeof startFixture>>;
let ownerToken: string;
const original = { ...API_CONFIG };

beforeAll(async () => {
  fixture = await startFixture();
  API_CONFIG.baseUrl = await fixture.app.listen({ host: "127.0.0.1", port: 0 }) + "/v1";
  API_CONFIG.enabled = true;
  ownerToken = (await fixture.register("owner@example.test", randomUUID(), "Owner", "Prefer not to say", "+12025550123")).token;
}, 30000);

afterAll(async () => {
  setAuthToken(null);
  Object.assign(API_CONFIG, original);
  await fixture?.close();
});

function plan(): Trip {
  return {
    id: randomUUID(), name: "Japan", destination: "Kyoto", visibility: "private", travelers: 2,
    createdBy: "Owner", createdAt: new Date().toISOString(), likedBy: [], comments: [],
    activities: [], members: [], polls: [], tripExpenses: [], media: [],
  };
}

async function publish(trip: Trip) {
  const receipt = await tripsApi.pushMutations([{
    id: trip.id, op: "upsert", entity: "trip", entityId: trip.id, updatedAt: trip.createdAt, data: trip,
  }]);
  expect(receipt.accepted).toEqual([trip.id]);
  const changes = await tripsApi.pullChanges();
  const version = changes.revisions?.find(row => row.id === trip.id);
  if (!version) throw new Error("Missing trip revision");
  expect(changes.trips.find(row => row.id === trip.id)).toMatchObject(trip);
  return version;
}

test("owner sync validates visits and counts a legacy destination without scheduled activities", async () => {
  setAuthToken(ownerToken);
  const trip = plan();
  for (const invalid of [
    { visitedDestinationIds: ["missing"] },
    { visitedDestinationIds: ["primary", "primary"] },
    { activities: [{ id: "a", day: 1, title: "Temple", category: "Activity", status: "visited" }] },
  ]) {
    await expect(tripsApi.pushMutations([{
      id: randomUUID(), op: "upsert", entity: "trip", entityId: trip.id,
      updatedAt: trip.createdAt, data: { ...trip, ...invalid },
    }])).rejects.toMatchObject({ status: 400 });
  }
  const { shareId, revision } = await publish({ ...trip, visitedDestinationIds: ["primary"] });
  const legacy = { id: "legacy", entity: "trip" as const, op: "upsert" as const, entityId: trip.id,
    updatedAt: new Date(Date.now() + 1000).toISOString(), data: trip };
  expect((await tripsApi.pushMutations([legacy])).rejected).toEqual([{ id: "legacy", reason: "stale" }]);
  expect(await sharingApi.progress(shareId)).toEqual({
    revision,
    activities: { visited: 0, pending: 0, skipped: 0, total: 0, percent: 0 },
    destinations: { visited: 1, total: 1, percent: 100 },
  });
  const cleared = await tripsApi.pushMutations([{ ...legacy, baseRevision: revision, data: { ...trip, visitedDestinationIds: [] } }]);
  expect(cleared.accepted).toEqual(["legacy"]);
  expect((await sharingApi.progress(shareId)).destinations.visited).toBe(0);
});

test("travelers can record and undo visits while followers only see progress", async () => {
  const member = await fixture.register("member@example.test", randomUUID(), "Member", "Prefer not to say", "+12025550123");
  setAuthToken(ownerToken);
  const trip: Trip = {
    ...plan(),
    destinations: [{ id: "k", name: "Kyoto" }, { id: "o", name: "Osaka" }, { id: "t", name: "Tokyo" }],
    visitedDestinationIds: ["o"],
    activities: [
      { id: "a", title: "Shrine", category: "Activity", day: 1, status: "planned", destinationId: "k" },
      { id: "b", title: "Walk", category: "Activity", day: 2, status: "completed" },
      { id: "c", title: "Market", category: "Shopping", day: 2, status: "skipped" },
      { id: "d", title: "Idea", category: "Activity", day: 0, status: "completed" },
    ],
  };
  const { shareId, revision } = await publish(trip);
  const initial = {
    revision,
    activities: { visited: 1, pending: 1, skipped: 1, total: 3, percent: 33 },
    destinations: { visited: 1, total: 3, percent: 33 },
  };
  const invite = await sharingApi.invite(shareId, { role: "follower" });
  setAuthToken(member.token);
  await expect(sharingApi.progress(shareId)).rejects.toMatchObject({ status: 403 });
  await sharingApi.accept({ token: invite.token });
  expect(await sharingApi.progress(shareId)).toEqual(initial);
  const view = await sharingApi.view(shareId);
  expect(view.trip.visitedDestinationIds).toEqual(["o"]);
  const updated: Trip = {
    ...view.trip, visitedDestinationIds: ["o", "k"],
    activities: view.trip.activities.map(a => a.id === "a" ? { ...a, status: "completed" } : a),
  };
  await expect(sharingApi.save(shareId, revision, updated)).rejects.toMatchObject({ status: 403 });
  setAuthToken(ownerToken);
  await sharingApi.changeRole(shareId, member.userId, "traveler");
  setAuthToken(member.token);
  for (const ids of [["primary"], ["k", "k"]]) {
    await expect(sharingApi.save(shareId, revision, { ...updated, visitedDestinationIds: ids }))
      .rejects.toMatchObject({ status: 400 });
  }
  await expect(apiFetch("/sharing/" + shareId + "/itinerary", {
    method: "PUT", body: { revision, activities: [{ ...updated.activities[0], status: "done" }] },
  })).rejects.toMatchObject({ status: 400 });
  expect(await sharingApi.progress(shareId)).toEqual(initial);
  const saved = await sharingApi.save(shareId, revision, updated);
  expect(saved.revision).toBe(revision + 1);
  await expect(sharingApi.save(shareId, revision, view.trip)).rejects.toMatchObject({ status: 409 });
  setAuthToken(ownerToken);
  expect(await sharingApi.progress(shareId)).toEqual({
    revision: saved.revision,
    activities: { visited: 2, pending: 0, skipped: 1, total: 3, percent: 67 },
    destinations: { visited: 2, total: 3, percent: 67 },
  });
  const synced = (await tripsApi.pullChanges()).trips.find(row => row.id === trip.id);
  expect(synced).toMatchObject({ visitedDestinationIds: ["o", "k"], activities: updated.activities });
  setAuthToken(member.token);
  const undone = await sharingApi.save(shareId, saved.revision, view.trip);
  expect(undone.trip.visitedDestinationIds).toEqual(["o"]);
  expect(await sharingApi.progress(shareId)).toEqual({ ...initial, revision: saved.revision + 1 });
});
