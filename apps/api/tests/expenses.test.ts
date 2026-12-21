import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { EntryInput, MemberRole, Trip } from "@tripsee/shared";
import { API_CONFIG, setAuthToken } from "../../mobile/src/api/config";
import { expenseApi } from "../../mobile/src/api/expenses";
import { sharingApi } from "../../mobile/src/api/sharing";
import { tripsApi } from "../../mobile/src/api/tripsApi";
import { startFixture } from "./fixture.js";

type Actor = { token: string; userId: string };
const original = { ...API_CONFIG };
let fixture: Awaited<ReturnType<typeof startFixture>>;
let owner: Actor, traveler: Actor, admin: Actor, follower: Actor;

beforeAll(async () => {
  fixture = await startFixture();
  API_CONFIG.baseUrl = await fixture.app.listen({ host: "127.0.0.1", port: 0 }) + "/v1";
  API_CONFIG.enabled = true;
  // Identical display names must never merge balances or confer permissions.
  [owner, traveler, admin, follower] = await Promise.all(["owner", "traveler", "admin", "follower"].map(
    role => fixture.register(role + "@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550123"),
  ));
}, 30000);

afterAll(async () => {
  setAuthToken(null);
  Object.assign(API_CONFIG, original);
  await fixture?.close();
});

async function createTrip(currency?: Trip["currency"]) {
  setAuthToken(owner.token);
  const createdAt = new Date().toISOString();
  const trip: Trip = {
    id: randomUUID(), currency, name: "Japan", destination: "Kyoto", visibility: "private", travelers: 3,
    createdBy: "Lee", createdAt, likedBy: [], comments: [], members: [], activities: [], polls: [], media: [],
    tripExpenses: [{
      id: "old", title: "Owner private", category: "Food", amount: 99, splitType: "equal",
      paidBy: "Lee", sharedWith: ["Lee"], createdAt,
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

function meal(payer = owner): EntryInput {
  return {
    kind: "expense", title: "Dinner", category: "Food", amountMinor: 1200, paidBy: payer.userId,
    sharedWith: [owner.userId, traveler.userId], splitType: "equal",
  };
}

const settings = { op: "settings", currency: "USD", budgetMinor: 8000 } as const;

test("only members with expense access see the shared ledger and only owners set its budget", async () => {
  const { shareId } = await createTrip();
  expect(await expenseApi.get(shareId)).toMatchObject({
    role: "owner", revision: 0, actorId: owner.userId, entries: [], summary: { totalMinor: 0 },
  });
  setAuthToken(follower.token);
  await expect(expenseApi.get(shareId)).rejects.toMatchObject({ status: 403 });
  await expect(expenseApi.change(shareId, 0, settings)).rejects.toMatchObject({ status: 403 });
  await join(shareId, follower, "follower");
  await expect(expenseApi.get(shareId)).rejects.toMatchObject({ status: 403 });
  await expect(expenseApi.change(shareId, 0, settings)).rejects.toMatchObject({ status: 403 });
  await join(shareId, admin, "admin");
  await expect(expenseApi.change(shareId, 0, settings)).rejects.toMatchObject({ status: 403 });
  setAuthToken(owner.token);
  const configured = await expenseApi.change(shareId, 0, settings);
  expect(configured).toMatchObject({ revision: 1, currency: "USD", budgetMinor: 8000 });
  await join(shareId, traveler, "traveler");
  expect((await sharingApi.view(shareId)).trip.tripExpenses).toEqual([]);
  const ledger = await expenseApi.get(shareId);
  expect(ledger.entries).toEqual([]);
  expect(ledger.role).toBe("traveler");
  expect(ledger.participants.filter(p => p.active).map(p => p.id).sort())
    .toEqual([owner.userId, admin.userId, traveler.userId].sort());
  await expect(expenseApi.change(shareId, 1, settings)).rejects.toMatchObject({ status: 403 });
});

test("custom splits and repayments settle by account ID without counting transfers as spending", async () => {
  const { shareId } = await createTrip();
  await join(shareId, traveler, "traveler");
  setAuthToken(owner.token);
  const entry: EntryInput = {
    ...meal(), splitType: "custom", customSplits: { [owner.userId]: 599, [traveler.userId]: 601 },
  };
  const added = await expenseApi.change(shareId, 0, { op: "add", entry });
  expect(added.summary.totalMinor).toBe(1200);
  expect(added.summary.balances).toEqual(expect.arrayContaining([
    expect.objectContaining({ userId: owner.userId, paidMinor: 1200, shareMinor: 599, netMinor: 601 }),
    expect.objectContaining({ userId: traveler.userId, paidMinor: 0, shareMinor: 601, netMinor: -601 }),
  ]));
  expect(added.summary.settlements).toEqual([{ from: traveler.userId, to: owner.userId, amountMinor: 601 }]);
  await expect(expenseApi.change(shareId, added.revision, {
    ...settings, currency: added.currency === "USD" ? "EUR" : "USD",
  })).rejects.toMatchObject({ status: 400 });
  setAuthToken(traveler.token);
  const repayment: EntryInput = {
    ...meal(traveler), kind: "repayment", category: "Misc", title: "Paid back", amountMinor: 601,
    sharedWith: [owner.userId],
  };
  const settled = await expenseApi.change(shareId, added.revision, { op: "add", entry: repayment });
  expect(settled.summary.totalMinor).toBe(1200);
  expect(settled.summary.balances.map(b => b.netMinor)).toEqual([0, 0]);
  expect(settled.summary.settlements).toEqual([]);
  setAuthToken(owner.token);
  expect((await expenseApi.get(shareId)).summary).toEqual(settled.summary);
});

test("invalid splits and unknown accounts leave the revision unchanged, concurrent edits conflict", async () => {
  const { shareId } = await createTrip();
  await join(shareId, traveler, "traveler");
  const entry = meal(traveler);
  for (const patch of [
    { paidBy: randomUUID() }, { sharedWith: [randomUUID()] }, { amountMinor: 0 }, { amountMinor: 1.5 },
    { sharedWith: [owner.userId, owner.userId] },
    { createdBy: owner.userId },
    { kind: "repayment" as const, category: "Misc" as const, sharedWith: [traveler.userId] },
    { splitType: "custom" as const, customSplits: { [owner.userId]: 600, [traveler.userId]: 599 } },
  ]) {
    await expect(expenseApi.change(shareId, 0, { op: "add", entry: { ...entry, ...patch } }))
      .rejects.toMatchObject({ status: 400 });
  }
  const race = await Promise.allSettled([entry, { ...entry, title: "Lunch" }].map(item =>
    expenseApi.change(shareId, 0, { op: "add", entry: item })));
  expect(race.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(race.find(r => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });
  const saved = await expenseApi.get(shareId);
  expect(saved.revision).toBe(1);
  expect(saved.entries).toHaveLength(1);
  expect(saved.entries[0].createdBy).toBe(traveler.userId);
});

test("travelers manage their own entries, admins can correct or remove another member's entries", async () => {
  const { shareId } = await createTrip();
  await join(shareId, admin, "admin");
  await join(shareId, traveler, "traveler");
  const entry = meal(traveler);
  const added = await expenseApi.change(shareId, 0, { op: "add", entry });
  const id = added.entries[0].id;
  const edit = { op: "edit", id, entry: { ...entry, amountMinor: 800 } } as const;
  const edited = await expenseApi.change(shareId, 1, edit);
  expect(edited.summary.totalMinor).toBe(800);
  expect((await expenseApi.change(shareId, 2, { op: "delete", id })).entries).toEqual([]);
  setAuthToken(owner.token);
  const expense = await expenseApi.change(shareId, 3, { op: "add", entry: meal() });
  const ownerId = expense.entries[0].id;
  setAuthToken(traveler.token);
  await expect(expenseApi.change(shareId, 4, { ...edit, id: ownerId })).rejects.toMatchObject({ status: 403 });
  await expect(expenseApi.change(shareId, 4, { op: "delete", id: ownerId })).rejects.toMatchObject({ status: 403 });
  setAuthToken(admin.token);
  const corrected = await expenseApi.change(shareId, 4, { ...edit, id: ownerId });
  expect(corrected.summary.totalMinor).toBe(800);
  expect((await expenseApi.change(shareId, 5, { op: "delete", id: ownerId })).summary.totalMinor).toBe(0);
});

test("removal retains debts but blocks new charges, trip deletion clears the ledger before restore", async () => {
  const { shareId, id } = await createTrip();
  await join(shareId, traveler, "traveler");
  setAuthToken(owner.token);
  const initial = await expenseApi.change(shareId, 0, { op: "add", entry: meal() });
  await sharingApi.remove(shareId, traveler.userId);
  const after = await expenseApi.get(shareId);
  expect(after.participants.find(p => p.id === traveler.userId)).toMatchObject({ active: false });
  expect(after.summary.balances).toEqual(expect.arrayContaining([
    expect.objectContaining({ userId: traveler.userId, netMinor: -600 }),
  ]));
  expect(after.summary.settlements).toEqual(initial.summary.settlements);
  await expect(expenseApi.change(shareId, after.revision, { op: "add", entry: meal() }))
    .rejects.toMatchObject({ status: 400 });
  setAuthToken(traveler.token);
  await expect(expenseApi.get(shareId)).rejects.toMatchObject({ status: 403 });
  setAuthToken(owner.token);
  const snapshot = (await tripsApi.pullChanges()).trips.find(row => row.id === id);
  expect(snapshot?.tripExpenses[0].title).toBe("Owner private");
  const now = Date.now();
  await tripsApi.pushMutations([{
    id: randomUUID(), entityId: id, entity: "trip", op: "delete", updatedAt: new Date(now).toISOString(),
  }]);
  await expect(expenseApi.get(shareId)).rejects.toMatchObject({ status: 404 });
  const updatedAt = new Date(now + 1).toISOString();
  await tripsApi.pushMutations([{
    id: randomUUID(), entityId: id, entity: "trip", op: "upsert", updatedAt, data: { ...snapshot, updatedAt },
  }]);
  expect(await expenseApi.get(shareId)).toMatchObject({ revision: 0, entries: [], summary: { totalMinor: 0 } });
});

test("repayments require an exact outstanding transfer and a party or manager, and can be undone", async () => {
  const { shareId } = await createTrip();
  await join(shareId, traveler, "traveler");
  await join(shareId, admin, "traveler");
  setAuthToken(owner.token);
  const added = await expenseApi.change(shareId, 0, { op: "add", entry: meal() });
  const payment: EntryInput = { ...meal(traveler), kind: "repayment", category: "Misc",
    title: "Paid", sharedWith: [owner.userId], amountMinor: 600 };
  setAuthToken(admin.token);
  await expect(expenseApi.change(shareId, 1, { op: "add", entry: payment })).rejects.toMatchObject({ status: 403 });
  setAuthToken(owner.token);
  await expect(expenseApi.change(shareId, 1, { op: "add", entry: { ...payment, amountMinor: 601 } }))
    .rejects.toMatchObject({ status: 400 });
  await sharingApi.remove(shareId, traveler.userId);
  const paid = await expenseApi.change(shareId, 1, { op: "add", entry: payment });
  expect(paid.summary.settlements).toEqual([]);
  await expect(expenseApi.change(shareId, 2, { op: "add", entry: payment })).rejects.toMatchObject({ status: 400 });
  const undone = await expenseApi.change(shareId, 2, { op: "delete", id: paid.entries[0].id });
  expect(undone.summary.settlements).toEqual(added.summary.settlements);
});

test("saving an old owner snapshot cannot erase a shared entry or expose its private notes", async () => {
  const { shareId, id } = await createTrip();
  await join(shareId, traveler, "traveler");
  setAuthToken(owner.token);
  const before = (await tripsApi.pullChanges()).trips.find(t => t.id === id)!;
  setAuthToken(traveler.token);
  await expenseApi.change(shareId, 0, { op: "add", entry: meal(traveler) });
  setAuthToken(owner.token);
  const updatedAt = new Date().toISOString();
  const bill = { ...before.tripExpenses[0], notes: "private notes", amount: 1.15 };
  const mutation = { id: randomUUID(), entity: "trip" as const, entityId: id, op: "upsert" as const, updatedAt,
    data: { ...before, updatedAt, tripExpenses: [bill] } };
  expect((await tripsApi.pushMutations([mutation])).accepted).toContain(mutation.id);
  expect((await tripsApi.pullChanges()).trips.find(t => t.id === id)?.tripExpenses).toEqual([bill]);
  setAuthToken(traveler.token);
  const ledger = await expenseApi.get(shareId);
  expect(ledger.entries).toHaveLength(1);
  expect(JSON.stringify(ledger)).not.toContain("private notes");
  expect((await sharingApi.view(shareId)).trip.tripExpenses).toEqual([]);
});

test("trip currency syncs and initializes only its own shared ledger", async () => {
  const euro = await createTrip("EUR");
  const legacy = await createTrip();
  expect((await tripsApi.pullChanges()).trips.find(t => t.id === euro.id)?.currency).toBe("EUR");
  expect((await expenseApi.get(legacy.shareId)).currency).toBe("INR");
  expect((await expenseApi.get(euro.shareId)).currency).toBe("EUR");
  await expect(expenseApi.change(euro.shareId, 0, settings, "INR")).rejects.toMatchObject({ status: 409 });
  await expenseApi.change(euro.shareId, 0, settings, "EUR");
  await join(euro.shareId, traveler, "traveler");
  expect((await expenseApi.get(euro.shareId)).currency).toBe("USD");
});
