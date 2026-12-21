import { eq, sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { expenseLedgers, trips, users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

test("Postgres enforces one bounded ledger per trip and integer minor units", async () => {
  const { db, close } = await startFixture();
  try {
    const [owner] = await db.insert(users).values({
      email: "ledger@example.test", passwordHash: "unused", profile: { fullName: "Jo", authMode: "email" },
    }).returning();
    const [trip] = await db.insert(trips).values({
      ownerId: owner.id, id: "t", updatedAt: new Date(),
    }).returning();
    const shareId = trip.shareId;
    const create = () => db.insert(expenseLedgers).values({ shareId }).returning();
    expect(await create()).toEqual([{ shareId, revision: 1, currency: "INR", budgetMinor: null, entries: [] }]);
    await expect(create()).rejects.toMatchObject({ cause: { code: "23505" } });

    const max = 99_999_999_999;
    const invalid = (constraint: string) => ({ cause: { code: "23514", constraint } });
    await expect(db.update(expenseLedgers).set({ revision: 0 }))
      .rejects.toMatchObject(invalid("ledger_revision_positive"));
    await expect(db.execute(sql`UPDATE expense_ledgers SET currency = 'XYZ'`))
      .rejects.toMatchObject(invalid("ledger_currency_valid"));
    for (const budgetMinor of [0, max + 1]) {
      await expect(db.update(expenseLedgers).set({ budgetMinor })).rejects.toMatchObject(invalid("ledger_budget_valid"));
    }
    await db.update(expenseLedgers).set({ currency: "EUR", budgetMinor: 1 });
    const [updated] = await db.update(expenseLedgers).set({ currency: "USD", budgetMinor: max }).returning();
    expect(updated.budgetMinor).toBe(max);

    // Raw SQL intentionally bypasses the app schema to exercise JSONB checks.
    const write = (entries: unknown) =>
      db.execute(sql`UPDATE expense_ledgers SET entries = ${JSON.stringify(entries)}::jsonb`);
    const expense = { kind: "expense", amountMinor: 1 };
    const repayment = { kind: "repayment", amountMinor: max };
    const full = Array(999).fill(expense).concat(repayment);
    await write(full);
    for (const malformed of [
      null, {}, [...full, expense], [null], [[expense]], [{ amountMinor: 1 }], [{ kind: "expense" }],
      [expense, { ...repayment, kind: "refund" }], [{ ...expense, kind: ["expense"] }],
      ...[null, "1", [1], 0, 1.5, max + 1].map(amountMinor => [{ ...expense, amountMinor }]),
    ]) {
      await expect(write(malformed)).rejects.toMatchObject(invalid("ledger_entries_valid"));
    }

    await db.delete(trips).where(eq(trips.shareId, shareId));
    expect(await db.select().from(expenseLedgers)).toEqual([]);
    await expect(create()).rejects.toMatchObject({ cause: { code: "23503" } });
  } finally {
    await close();
  }
}, 30_000);
