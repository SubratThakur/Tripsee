import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { MemberRole, NewPoll, Trip } from "@tripsee/shared";
import { API_CONFIG, setAuthToken } from "../../mobile/src/api/config";
import { pollApi } from "../../mobile/src/api/polls";
import { sharingApi } from "../../mobile/src/api/sharing";
import { tripsApi } from "../../mobile/src/api/tripsApi";
import { groupPolls, pollBallots } from "../src/schema.js";
import { startFixture } from "./fixture.js";

type Actor = { token: string; userId: string };
let fixture: Awaited<ReturnType<typeof startFixture>>;
let owner: Actor, traveler: Actor, other: Actor, admin: Actor;
const original = { ...API_CONFIG };
const lunch: NewPoll = { type: "single", title: "Lunch", options: ["Soba", "Udon"] };

beforeAll(async () => {
  fixture = await startFixture();
  API_CONFIG.baseUrl = await fixture.app.listen({ host: "127.0.0.1", port: 0 }) + "/v1";
  API_CONFIG.enabled = true;
  [owner, traveler, other, admin] = await Promise.all(["owner", "traveler", "other", "admin"].map(
    role => fixture.register(role + "@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550123"),
  ));
}, 30000);

afterAll(async () => {
  setAuthToken(null);
  Object.assign(API_CONFIG, original);
  await fixture?.close();
});

async function createTrip() {
  setAuthToken(owner.token);
  const createdAt = new Date().toISOString();
  const trip: Trip = {
    id: randomUUID(), name: "Japan", destination: "Kyoto", visibility: "private", travelers: 3,
    createdBy: "Lee", createdAt, likedBy: [], comments: [], members: [], activities: [], tripExpenses: [], media: [],
    polls: [{
      id: "local", title: "Owner only", type: "single", createdAt, createdBy: "Lee",
      options: [{ id: "a", label: "A", voters: ["Lee"] }, { id: "b", label: "B", voters: [] }],
    }],
  };
  await tripsApi.pushMutations([{
    id: randomUUID(), op: "upsert", entity: "trip", entityId: trip.id, updatedAt: createdAt, data: trip,
  }]);
  const version = (await tripsApi.pullChanges()).revisions?.find(row => row.id === trip.id);
  if (!version) throw new Error("Missing trip revision");
  return version;
}

async function join(shareId: string, actor: Actor, role: MemberRole) {
  setAuthToken(owner.token);
  const { token } = await sharingApi.invite(shareId, { role });
  setAuthToken(actor.token);
  await sharingApi.accept({ token });
}

test("shared polls are isolated from owner snapshots, other trips and nonmembers", async () => {
  const { shareId, id: tripId } = await createTrip();
  const second = await createTrip();
  expect(await pollApi.get(shareId)).toEqual({ canCreate: true, polls: [] });
  const { id } = (await pollApi.change(shareId, { op: "create", poll: lunch })).polls[0];
  await expect(pollApi.change(second.shareId, { op: "delete", id })).rejects.toMatchObject({ status: 404 });
  expect((await tripsApi.pullChanges()).trips.find(t => t.id === tripId)?.polls).toMatchObject([{ title: "Owner only" }]);
  setAuthToken(other.token);
  await expect(pollApi.get(shareId)).rejects.toMatchObject({ status: 403 });
  await expect(pollApi.change(shareId, { op: "vote", id, choices: [0] })).rejects.toMatchObject({ status: 403 });
  await join(shareId, other, "follower");
  expect((await sharingApi.view(shareId)).trip.polls).toEqual([]);
  expect(await pollApi.get(shareId)).toMatchObject({
    canCreate: false, polls: [{ id, title: "Lunch", canVote: false, canManage: false }],
  });
  await expect(pollApi.change(shareId, { op: "create", poll: lunch })).rejects.toMatchObject({ status: 403 });
  await expect(pollApi.change(shareId, { op: "vote", id, choices: [0] })).rejects.toMatchObject({ status: 403 });
});

test("same-name voters submit concurrently, replace and withdraw independent ballots", async () => {
  const { shareId } = await createTrip();
  await join(shareId, traveler, "traveler");
  await join(shareId, other, "traveler");
  const { id, leaders } = (await pollApi.change(shareId, { op: "create", poll: lunch })).polls[0];
  expect(leaders).toEqual([]);
  // The mobile client snapshots its bearer token before the first await.
  const first = pollApi.change(shareId, { op: "vote", id, choices: [0] });
  setAuthToken(traveler.token);
  await Promise.all([first, pollApi.change(shareId, { op: "vote", id, choices: [1] })]);
  expect((await pollApi.get(shareId)).polls[0]).toMatchObject({
    voterCount: 2, myChoices: [1], leaders: [0, 1], options: [{ count: 1 }, { count: 1 }],
  });
  const replaced = await pollApi.change(shareId, { op: "vote", id, choices: [0] });
  expect(replaced.polls[0]).toMatchObject({
    voterCount: 2, myChoices: [0], leaders: [0], options: [{ count: 2 }, { count: 0 }],
  });
  const withdrawn = await pollApi.change(shareId, { op: "vote", id, choices: [] });
  expect(withdrawn.polls[0]).toMatchObject({ voterCount: 1, myChoices: [], options: [{ count: 1 }, { count: 0 }] });
  await sharingApi.remove(shareId, traveler.userId);
  setAuthToken(other.token);
  await sharingApi.remove(shareId, other.userId);
  await expect(pollApi.get(shareId)).rejects.toMatchObject({ status: 403 });
  setAuthToken(owner.token);
  expect((await pollApi.get(shareId)).polls[0]).toMatchObject({ voterCount: 1, leaders: [0], myChoices: [] });
  await pollApi.change(shareId, { op: "delete", id });
  expect(await fixture.db.select().from(pollBallots).where(eq(pollBallots.pollId, id))).toEqual([]);
});

test("multi-select counts people once, only creator or managers decide, closing freezes voting", async () => {
  const { shareId } = await createTrip();
  await join(shareId, other, "traveler");
  await join(shareId, admin, "admin");
  await join(shareId, traveler, "traveler");
  const poll: NewPoll = { type: "multiple", title: "Stops", options: ["Kyoto", "Osaka", "Tokyo"] };
  const created = await pollApi.change(shareId, { op: "create", poll });
  const { id } = created.polls[0];
  expect(created.polls[0].canManage).toBe(true);
  await pollApi.change(shareId, { op: "vote", id, choices: [0, 1] });
  setAuthToken(other.token);
  const voted = await pollApi.change(shareId, { op: "vote", id, choices: [1, 2] });
  expect(voted.polls[0]).toMatchObject({
    canManage: false, leaders: [1], voterCount: 2, options: [{ count: 1 }, { count: 2 }, { count: 1 }],
  });
  await expect(pollApi.change(shareId, { op: "close", id })).rejects.toMatchObject({ status: 403 });
  await expect(pollApi.change(shareId, { op: "delete", id })).rejects.toMatchObject({ status: 403 });
  setAuthToken(traveler.token);
  await expect(pollApi.change(shareId, { op: "close", id, decision: 3 })).rejects.toMatchObject({ status: 400 });
  const closed = await pollApi.change(shareId, { op: "close", id, decision: 1, decisionNote: "Book tickets" });
  expect(closed.polls[0]).toMatchObject({
    closedAt: expect.any(String), canVote: false, decision: 1, decisionNote: "Book tickets",
  });
  await expect(pollApi.change(shareId, { op: "vote", id, choices: [] })).rejects.toMatchObject({ status: 409 });
  setAuthToken(admin.token);
  await expect(pollApi.change(shareId, { op: "close", id })).rejects.toMatchObject({ status: 409 });
  expect((await pollApi.change(shareId, { op: "delete", id })).polls).toEqual([]);
});

test("invalid options, choices and expired votes are rejected without recording ballots", async () => {
  const { shareId } = await createTrip();
  await join(shareId, admin, "admin");
  for (const options of [["a"], ["A", " a "], ["a", "  "], Array.from({ length: 13 }, (_, i) => String(i))]) {
    await expect(pollApi.change(shareId, { op: "create", poll: { ...lunch, options } }))
      .rejects.toMatchObject({ status: 400 });
  }
  await expect(pollApi.change(shareId, { op: "create", poll: { ...lunch, deadline: new Date(0).toISOString() } }))
    .rejects.toMatchObject({ status: 400 });
  const poll: NewPoll = {
    title: "Take the train?", type: "yesno", options: [], deadline: new Date(Date.now() + 3600000).toISOString(),
  };
  const { id, options } = (await pollApi.change(shareId, { op: "create", poll })).polls[0];
  expect(options.map(o => o.label)).toEqual(["Yes", "No"]);
  for (const choices of [[0, 1], [0, 0], [2], [-1], [0.5]]) {
    await expect(pollApi.change(shareId, { op: "vote", id, choices })).rejects.toMatchObject({ status: 400 });
  }
  await fixture.db.update(groupPolls).set({ deadline: new Date(0) }).where(eq(groupPolls.id, id));
  await expect(pollApi.change(shareId, { op: "vote", id, choices: [1] })).rejects.toMatchObject({ status: 409 });
  expect((await pollApi.get(shareId)).polls[0]).toMatchObject({ canVote: false, voterCount: 0, leaders: [] });
  const labels = Array.from({ length: 12 }, (_, i) => "Choice " + (i + 1));
  const board = await pollApi.change(shareId, { op: "create", poll: { ...lunch, options: labels } });
  const full = board.polls.find(p => p.id !== id);
  if (!full) throw new Error("Missing twelve-option poll");
  const voted = await pollApi.change(shareId, { op: "vote", id: full.id, choices: [11] });
  expect(voted.polls.find(p => p.id === full.id)?.leaders).toEqual([11]);
});

test("deleting the trip removes its shared polls and ballots", async () => {
  const { shareId, id: entityId } = await createTrip();
  const { id } = (await pollApi.change(shareId, { op: "create", poll: lunch })).polls[0];
  await pollApi.change(shareId, { op: "vote", id, choices: [1] });
  await tripsApi.pushMutations([{
    id: randomUUID(), entityId, entity: "trip", op: "delete", updatedAt: new Date().toISOString(),
  }]);
  await expect(pollApi.get(shareId)).rejects.toMatchObject({ status: 404 });
  expect(await fixture.db.select().from(groupPolls).where(eq(groupPolls.id, id))).toEqual([]);
  expect(await fixture.db.select().from(pollBallots).where(eq(pollBallots.pollId, id))).toEqual([]);
});

test("retries count once and a concurrent close freezes exactly the accepted ballots", async () => {
  const { shareId } = await createTrip();
  await join(shareId, traveler, "traveler");
  setAuthToken(owner.token);
  const options = ["Bus, then train", 'The "express"'];
  const { id } = (await pollApi.change(shareId, { op: "create", poll: { ...lunch, options } })).polls[0];
  const url = API_CONFIG.baseUrl + "/sharing/" + shareId + "/polls";
  const headers = { Authorization: "Bearer " + traveler.token, "Content-Type": "application/json" };
  const vote = { op: "vote" as const, id, choices: [0] };
  const spoof = await fetch(url, { method: "POST", headers, body: JSON.stringify({ ...vote, userId: owner.userId }) });
  expect(spoof.status).toBe(400);
  await Promise.all([pollApi.change(shareId, vote), pollApi.change(shareId, vote)]);
  const raw = await (await fetch(url, { headers })).json();
  expect(raw.polls[0]).toMatchObject({ voterCount: 1, myChoices: [], options: options.map(label => ({ label })) });
  expect(JSON.stringify(raw)).not.toContain(owner.userId);
  expect(raw.polls[0]).not.toHaveProperty("ballots");

  const [response, closed] = await Promise.all([
    fetch(url, { method: "POST", headers, body: JSON.stringify({ ...vote, choices: [1] }) }),
    pollApi.change(shareId, { op: "close", id }),
  ]);
  expect([200, 409]).toContain(response.status);
  expect(closed.polls[0].voterCount).toBe(response.status === 200 ? 2 : 1);
  expect(await pollApi.get(shareId)).toEqual(closed);
});
