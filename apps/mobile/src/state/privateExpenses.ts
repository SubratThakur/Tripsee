import { plannerKey as person, parsePrivateExpense, parseMoney, summarizeExpenses, type EntryInput, type Ledger, type LedgerEntry } from "@tripsee/shared";
import type { Trip, TripExpense } from "./types";

// Private planner names have no relationship to authenticated group members.
const nameOf = (id: string) => id.slice(1);

export function privateLedger(trip: Trip, canEdit: boolean) {
  const active = new Set(trip.members.map(m => m.name));
  const owner = trip.members.find(m => m.id === "owner")?.name ?? trip.createdBy;
  active.add(owner);
  const names = new Set(active);
  const entries: LedgerEntry[] = [];
  const invalid: TripExpense[] = [];
  for (const item of trip.tripExpenses) {
    const parsed = parsePrivateExpense(item);
    if (!parsed.success) {
      invalid.push(item);
      continue;
    }
    names.add(item.paidBy);
    item.sharedWith.forEach(name => names.add(name));
    entries.push({ ...parsed.data, id: item.id, createdAt: item.createdAt, createdBy: person(owner) });
  }
  const participants = Array.from(names, name => ({ id: person(name), name, active: active.has(name) }));
  const ledger: Ledger = {
    participants, actorId: person(owner), role: canEdit ? "owner" : "follower", entries,
    currency: trip.currency ?? "INR", budgetMinor: parseMoney(trip.budget ?? "") || null, revision: trip.revision ?? 0,
    summary: summarizeExpenses(entries, participants.map(p => p.id)),
  };
  return { ledger, invalid };
}

export function privateExpense(entry: EntryInput): Omit<TripExpense, "id" | "createdAt"> {
  return {
    title: entry.title, category: entry.category, amount: entry.amountMinor / 100, notes: entry.notes,
    paidBy: nameOf(entry.paidBy), sharedWith: entry.sharedWith.map(nameOf), splitType: entry.splitType,
    customSplits: entry.customSplits && Object.fromEntries(Object.entries(entry.customSplits)
      .map(([id, value]) => [nameOf(id), value / 100])),
  };
}
