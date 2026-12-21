import { AccessError } from "./accessError.js";
import { randomUUID } from "node:crypto";
import { and, eq, ne, or, sql } from "drizzle-orm";
import { summarizeExpenses, type Ledger, type LedgerChange, type LedgerEntry } from "@tripsee/shared";
import type { Db } from "./db.js";
import { expenseLedgers, memberships, users } from "./schema.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Stored = typeof expenseLedgers.$inferSelect;
const forbidden = () => new AccessError(403, "FORBIDDEN", "You cannot change this expense.");
const invalid = (message: string) => new AccessError(400, "INVALID_EXPENSE", message);

function apply(row: Stored, change: LedgerChange, actorId: string, role: Ledger["role"], active: Set<string>) {
  if (change.op === "settings") {
    if (role !== "owner") throw forbidden();
    if (row.entries.length && change.currency !== row.currency) throw invalid("Remove all entries before changing currency.");
    row.currency = change.currency;
    row.budgetMinor = change.budgetMinor;
    return;
  }

  let existing: LedgerEntry | undefined;
  if (change.op !== "add") {
    existing = row.entries.find(item => item.id === change.id);
    if (!existing) throw new AccessError(404, "MISSING_ENTRY", "Entry no longer available.");
    if (role === "traveler" && existing.createdBy !== actorId) throw forbidden();
    if (change.op === "delete") {
      row.entries = row.entries.filter(item => item.id !== change.id);
      return;
    }
  }
  if (!existing && row.entries.length >= 1000) throw invalid("This ledger already has 1,000 entries.");
  const { entry } = change;
  if (existing?.kind === "repayment" || (existing && entry.kind === "repayment")) {
    throw invalid("Delete and record a repayment again to correct it.");
  }
  if (entry.kind === "repayment") {
    if (role === "traveler" && actorId !== entry.paidBy && actorId !== entry.sharedWith[0]) throw forbidden();
    // Allow a former member's remaining balance to be settled without reopening access.
    const { settlements } = summarizeExpenses(row.entries, []);
    if (!settlements.some(s => s.from === entry.paidBy && s.to === entry.sharedWith[0] && s.amountMinor === entry.amountMinor)) {
      throw invalid("Choose a current settlement to record a repayment.");
    }
  } else {
    if (!active.has(entry.paidBy) && existing?.paidBy !== entry.paidBy) throw invalid("Choose an active payer.");
    const previous = new Set(existing?.sharedWith);
    if (entry.sharedWith.some(id => !active.has(id) && !previous.has(id))) throw invalid("Choose current trip members.");
  }
  if (existing) {
    row.entries = row.entries.map(item => item === existing
      ? { ...entry, id: item.id, createdBy: item.createdBy, createdAt: item.createdAt } : item);
  } else {
    row.entries.unshift({ ...entry, id: randomUUID(), createdBy: actorId, createdAt: new Date().toISOString() });
  }
}

// The caller locks the live trip before checking membership, just like invitation and itinerary writes.
export async function readOrChangeLedger(tx: Tx, trip: { shareId: string; ownerId: string; currency?: Ledger["currency"] },
  actorId: string, role: Ledger["role"], mutation?: { revision: number; change: LedgerChange; expectedCurrency?: Ledger["currency"] }): Promise<Ledger> {
  const { shareId, ownerId } = trip;
  const [stored] = await tx.select().from(expenseLedgers).where(eq(expenseLedgers.shareId, shareId));
  const row: Stored = stored ?? { shareId, revision: 0, currency: trip.currency ?? "INR", budgetMinor: null, entries: [] };
  // An empty ledger inherits the trip default and can change currency at revision zero.
  if (mutation && (mutation.revision !== row.revision ||
    (mutation.expectedCurrency !== undefined && mutation.expectedCurrency !== row.currency))) {
    throw new AccessError(409, "STALE", "Expenses changed. Reload before saving.");
  }
  const people = await tx.select({ id: users.id, name: sql<string>`${users.profile}->>'fullName'` })
    .from(users).leftJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.shareId, shareId)))
    .where(or(eq(users.id, ownerId), ne(memberships.role, "follower"))).orderBy(users.id);
  const active = new Set(people.map(person => person.id));
  if (mutation) {
    apply(row, mutation.change, actorId, role, active);
    row.revision++;
    if (Buffer.byteLength(JSON.stringify(row.entries)) > 4 * 1024 * 1024) throw invalid("This ledger has reached its size limit.");
    await tx.insert(expenseLedgers).values(row).onConflictDoUpdate({
      target: expenseLedgers.shareId, set: { revision: row.revision, entries: row.entries,
        currency: row.currency, budgetMinor: row.budgetMinor },
    });
  }
  const { revision, currency, budgetMinor, entries } = row;
  const participants = people.map(person => ({ ...person, active: true }));
  const past = new Set(entries.flatMap(e => [e.createdBy, e.paidBy, ...e.sharedWith]));
  for (const id of past) {
    if (!active.has(id)) participants.push({ id, name: "Member " + id.slice(0, 8), active: false });
  }
  return { revision, currency, budgetMinor, entries, role, actorId, participants,
    summary: summarizeExpenses(entries, participants.map(p => p.id)) };
}
