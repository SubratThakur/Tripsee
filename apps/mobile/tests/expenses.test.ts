import { expect, test, vi } from "vitest";
import {
  batchSchema, entryInput, formatMoney, parseMoney, splitAmounts, summarizeExpenses, type EntryInput,
} from "@tripsee/shared";
import { buildNotifications } from "../src/core/notifications";
import { privateExpense, privateLedger } from "../src/state/privateExpenses";
import { createActions, initialState } from "../src/state/usePersistedAppState";
import { buildPushItems } from "../src/sync/syncService";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
const meal: EntryInput = {
  category: "Food", amountMinor: 1000, title: "Dinner", kind: "expense",
  paidBy: "a", sharedWith: ["a", "b", "c"], splitType: "equal",
};

test("money input uses decimal digits and minor units without float rounding", () => {
  expect(parseMoney(" 1.15 ")).toBe(115);
  expect(parseMoney("0.01")).toBe(1);
  expect(parseMoney("999999999.99")).toBe(99999999999);
  for (const value of ["-10", "1e4", "0.009", "", "Infinity", "1000000000"]) {
    expect(parseMoney(value)).toBeUndefined();
  }
  expect(formatMoney(-1, "EUR")).toBe("-€0.01");
  expect(formatMoney(1200, "USD")).toBe("$12.00");
});

test("shares preserve every cent including amounts smaller than the group size", () => {
  expect([...splitAmounts(meal).values()]).toEqual([334, 333, 333]);
  expect([...splitAmounts({ ...meal, amountMinor: 1 }).values()]).toEqual([1, 0, 0]);
  const summary = summarizeExpenses([{ ...meal, amountMinor: 1, paidBy: "c" }], []);
  expect(summary.settlements).toEqual([{ from: "a", to: "c", amountMinor: 1 }]);
});

test("custom splits allow excluding the payer and reject mismatched shares", () => {
  const custom = { ...meal, splitType: "custom", sharedWith: ["b", "c"] };
  for (const customSplits of [undefined, { b: 1000 }, { b: 999, c: 1, a: 1 }, { b: 0, c: 1000 },
    { b: 600, c: 399 }, { b: 600, c: 400.1 }, { b: 500, d: 500 }]) {
    expect(entryInput.safeParse({ ...custom, customSplits }).success).toBe(false);
  }
  const entry = entryInput.parse({ ...custom, customSplits: { b: 200, c: 800 } });
  expect(summarizeExpenses([entry], []).balances).toContainEqual({
    userId: "a", paidMinor: 1000, shareMinor: 0, netMinor: 1000,
  });
});

test("settling a mixed group zeroes outstanding balances without changing paid amounts or spend", () => {
  const entries = Array.from({ length: 150 }, (_, i) => ({
    ...meal, amountMinor: i + 1, paidBy: ["a", "b", "c", "d"][i % 4],
  }));
  const { balances, settlements, totalMinor } = summarizeExpenses(entries, []);
  expect(balances.reduce((sum, row) => sum + row.netMinor, 0)).toBe(0);
  const payments: EntryInput[] = settlements.map(s => ({
    ...meal, kind: "repayment", paidBy: s.from, sharedWith: [s.to], amountMinor: s.amountMinor,
  }));
  const final = summarizeExpenses([...entries, ...payments], []);
  expect(final.totalMinor).toBe(totalMinor);
  expect(final.settlements).toEqual([]);
  expect(final.balances).toEqual(balances.map(row => ({ ...row, netMinor: 0 })));
});

test("private edits round trip through the offline queue with original dates and former travelers", () => {
  let current = initialState;
  const actions = createActions(update => { current = update(current); });
  actions.addTrip({ name: "Weekend", destination: "Port", travelers: 2, visibility: "private", createdBy: "Lee" });
  const id = current.trips[0].id;
  actions.addMember(id, { name: "constructor", role: "traveler" });
  const entry: EntryInput = {
    ...meal, paidBy: ":Lee", sharedWith: [":Lee", ":constructor"], amountMinor: 115,
    splitType: "custom", customSplits: { ":Lee": 15, ":constructor": 100 },
  };
  actions.addTripExpense(id, privateExpense(entry));
  const first = current.trips[0].tripExpenses[0];
  const alerts = buildNotifications([{ ...current.trips[0], currency: "EUR" }], "constructor");
  expect(alerts.find(a => a.id === "ex-" + first.id)?.body).toContain("€1.15");
  actions.editTripExpense(id, first.id, privateExpense({ ...entry, notes: "Lunch" }));
  actions.removeMember(id, current.trips[0].members.find(m => m.name === "constructor")!.id);
  const { ledger } = privateLedger(current.trips[0], true);
  expect(ledger.entries[0]).toMatchObject({ ...entry, createdAt: first.createdAt, notes: "Lunch" });
  expect(ledger.participants[1].active).toBe(false);
  expect(ledger.summary.settlements[0].amountMinor).toBe(100);
  const batch = JSON.parse(JSON.stringify({ items: buildPushItems(current) }));
  expect(batchSchema.parse(batch).items).toHaveLength(1);
  batch.items[0].data.tripExpenses[0].customSplits.Lee = 0.16;
  expect(batchSchema.safeParse(batch).success).toBe(false);
  actions.deleteTripExpense(id, first.id);
  expect(privateLedger(current.trips[0], true).ledger.summary.totalMinor).toBe(0);
});

test("currency belongs to each trip and survives queued sync without a budget", () => {
  let state = initialState;
  const actions = createActions(update => { state = update(state); });
  const base = { name: "Break", destination: "Paris", travelers: 1, visibility: "private" } as const;
  actions.addTrip({ ...base, currency: "EUR" });
  actions.addTrip(base);
  expect(state.trips.slice(0, 2).map(t => privateLedger(t, true).ledger.currency)).toEqual(["INR", "EUR"]);
  expect(privateLedger({ ...state.trips[1], currency: undefined }, true).ledger.currency).toBe("INR");
  const batch = JSON.parse(JSON.stringify({ items: buildPushItems(state) }));
  const item = batch.items.find((row: { entityId: string }) => row.entityId === state.trips[1].id);
  expect(item.data.currency).toBe("EUR");
  expect(item.data.budget).toBeUndefined();
  expect(batchSchema.safeParse(batch).success).toBe(true);
  item.data.currency = "invalid";
  expect(batchSchema.safeParse(batch).success).toBe(false);
});
