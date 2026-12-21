import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { trips, users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

test("destination constraint preserves legacy and deleted trips and validates ordered stops", async () => {
  const { db, close } = await startFixture();
  try {
    const [owner] = await db.insert(users).values({
      email: "migration@example.test", passwordHash: "unused",
      profile: { fullName: "Lee", authMode: "email" },
    }).returning({ id: users.id });

    // Exercise PostgreSQL directly, bypassing application validation.
    const insert = (id: string, destinations?: unknown) => {
      const snapshot = JSON.stringify({ id, destination: "Goa", destinations });
      return db.execute(sql`INSERT INTO trips (owner_id, id, snapshot, updated_at)
        VALUES (${owner.id}, ${id}, ${snapshot}::jsonb, now())`);
    };
    await insert("legacy");
    await db.insert(trips).values({ ownerId: owner.id, id: "deleted", snapshot: null, updatedAt: new Date() });
    const first = { id: "a", name: "Goa" };
    const second = { id: "b", name: "Delhi" };
    const max = Array.from({ length: 30 }, (_, i) => ({ id: String(i), name: i ? "Delhi" : "Goa" }));
    await insert("one", [first]);
    await insert("many", max);
    for (const invalid of [
      null, first, [], [second, first], [...max, first], [first, null],
      [first, { name: "Delhi" }], [first, { id: 1, name: "Delhi" }], [first, { id: "b", name: [] }],
    ]) {
      await expect(insert("bad", invalid)).rejects.toMatchObject({
        cause: { code: "23514", constraint: "trip_destinations_valid" },
      });
    }
    const rows = await db.select({ snapshot: trips.snapshot }).from(trips).orderBy(trips.id);
    expect(rows.map(row => row.snapshot)).toEqual([
      null, { id: "legacy", destination: "Goa" },
      { id: "many", destination: "Goa", destinations: max },
      { id: "one", destination: "Goa", destinations: [first] },
    ]);
  } finally {
    await close();
  }
}, 30_000);
