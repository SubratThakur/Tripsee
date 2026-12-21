import { z } from "zod";
import { accessRole } from "./sharing";

export const expenseCategory = z.enum(["Flight","Hotel","Taxi","Food","Shopping","Tickets","Fuel","Misc"]);
export const currency = z.enum(["INR", "USD", "EUR"]);
const limit = 99_999_999_999;
const money = z.int().positive().max(limit);
const key = z.string().min(1).max(201);
const label = z.string().trim().min(1).max(200);

export function parseMoney(text: string): number | undefined {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return;
  const amount = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (amount <= limit) return amount;
}

export function formatMoney(minor: number, unit: z.infer<typeof currency>) {
  const symbol = { INR: "₹", USD: "$", EUR: "€" }[unit];
  return (minor < 0 ? "-" : "") + symbol + (Math.abs(minor) / 100).toFixed(2);
}

const fields = {
  kind: z.enum(["expense", "repayment"]), title: label, amountMinor: money, category: expenseCategory,
  paidBy: key, sharedWith: z.array(key).min(1).max(1000),
  splitType: z.enum(["equal", "custom"]), customSplits: z.record(key, money).optional(),
  notes: z.string().trim().max(4096).optional(),
};
export type EntryInput = z.infer<typeof rawEntry>;
const rawEntry = z.strictObject(fields);

function validateSplit(entry: EntryInput, ctx: z.RefinementCtx) {
  const { sharedWith, splitType, customSplits, amountMinor } = entry;
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  if (new Set(sharedWith).size !== sharedWith.length) issue("Choose each participant once.");
  if (entry.kind === "repayment" && (sharedWith.length !== 1 || sharedWith[0] === entry.paidBy || splitType !== "equal")) {
    issue("A repayment must go to one other person.");
  }
  if (splitType === "equal") {
    if (customSplits !== undefined) issue("Remove custom amounts for an equal split.");
  } else if (!customSplits || Object.keys(customSplits).length !== sharedWith.length ||
    sharedWith.some(id => !Object.prototype.hasOwnProperty.call(customSplits, id)) ||
    Object.values(customSplits).reduce((sum, n) => sum + n, 0) !== amountMinor) {
    issue("Enter each selected person's share. Shares must add up to the expense total.");
  }
}

export const entryInput = rawEntry.superRefine(validateSplit);
const ledgerEntry = rawEntry.extend({ id: key, createdBy: key, createdAt: z.iso.datetime() }).superRefine(validateSplit);
export type LedgerEntry = z.infer<typeof ledgerEntry>;
const settings = { currency, budgetMinor: money.nullable() };
export const ledgerChange = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), entry: entryInput }),
  z.strictObject({ op: z.literal("edit"), id: key, entry: entryInput }),
  z.strictObject({ op: z.literal("delete"), id: key }),
  z.strictObject({ op: z.literal("settings"), ...settings }),
]);
export type LedgerChange = z.infer<typeof ledgerChange>;
const revision = z.int().nonnegative();
export const expenseMutation = z.strictObject({ revision, change: ledgerChange, expectedCurrency: currency.optional() });
export const ledgerResponse = z.object({
  ...settings, revision, actorId: key, role: accessRole,
  participants: z.array(z.object({ id: key, name: label, active: z.boolean() })),
  entries: z.array(ledgerEntry).max(1000),
  summary: z.object({
    totalMinor: z.int().nonnegative(),
    balances: z.array(z.object({ userId: key, paidMinor: z.int(), shareMinor: z.int(), netMinor: z.int() })),
    settlements: z.array(z.object({ from: key, to: key, amountMinor: z.int().positive() })),
  }),
});
export type Ledger = z.infer<typeof ledgerResponse>;

/** Assign indivisible units in the recorded participant order, independent of later roster changes. */
export function splitAmounts(entry: EntryInput) {
  const size = entry.sharedWith.length;
  const floor = Math.floor(entry.amountMinor / size);
  return new Map(entry.sharedWith.map((id, i) => [id, entry.splitType === "custom"
    ? entry.customSplits![id] : floor + Number(i < entry.amountMinor % size)]));
}

export function summarizeExpenses(entries: readonly EntryInput[], participants: string[]): Ledger["summary"] {
  const rows = new Map<string, Ledger["summary"]["balances"][number]>();
  function balance(userId: string) {
    let row = rows.get(userId);
    if (!row) {
      row = { userId, paidMinor: 0, shareMinor: 0, netMinor: 0 };
      rows.set(userId, row);
    }
    return row;
  }
  participants.forEach(balance);
  let totalMinor = 0;
  for (const entry of entries) {
    const payer = balance(entry.paidBy);
    payer.netMinor += entry.amountMinor;
    if (entry.kind === "repayment") {
      balance(entry.sharedWith[0]).netMinor -= entry.amountMinor;
      continue;
    }
    totalMinor += entry.amountMinor;
    payer.paidMinor += entry.amountMinor;
    for (const [id, share] of splitAmounts(entry)) {
      const row = balance(id);
      row.shareMinor += share;
      row.netMinor -= share;
    }
  }
  const balances = Array.from(rows.values());
  const ordered = balances.filter(row => row.netMinor !== 0)
    .map(row => ({ id: row.userId, amount: Math.abs(row.netMinor), owes: row.netMinor < 0 }))
    .sort((a,b) => b.amount - a.amount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const debtors = ordered.filter(row => row.owes);
  const creditors = ordered.filter(row => !row.owes);
  const settlements: Ledger["summary"]["settlements"] = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const from = debtors[i], to = creditors[j];
    const amountMinor = Math.min(from.amount, to.amount, limit);
    settlements.push({ from: from.id, to: to.id, amountMinor });
    from.amount -= amountMinor;
    to.amount -= amountMinor;
    if (!from.amount) i++;
    if (!to.amount) j++;
  }
  return { totalMinor, balances, settlements };
}
