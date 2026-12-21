import { sql } from "drizzle-orm";
import { test, expect } from "vitest";
import { users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

test("Postgres protects activity statuses and visited IDs while accepting legacy trips and deletions", async () => {
  const { db, close } = await startFixture();
  try {
    const [owner] = await db.insert(users).values({
      email: "tracking@example.test", passwordHash: "unused",
      profile: { fullName: "Lee", authMode: "email" },
    }).returning({ id: users.id });

    // Bypass the API to exercise the migrated checks independently.
    const save = (fields: Record<string, unknown> | null) => {
      const snapshot = fields && JSON.stringify({ id: "t", destination: "Goa", ...fields });
      return db.execute(sql`INSERT INTO trips (owner_id, id, snapshot, updated_at)
        VALUES (${owner.id}, 't', ${snapshot}::jsonb, now())
        ON CONFLICT (owner_id, id) DO UPDATE SET snapshot = excluded.snapshot`);
    };
    await save({});
    await save({ activities: [], visitedDestinationIds: [] });
    const ids = Array.from({ length: 30 }, (_, i) => String(i));
    const activities = ["planned", "completed", "skipped"].map(status => ({ status }));
    await save({ activities, visitedDestinationIds: ids });

    for (const invalid of [null, {}, [null], [[{ status: "planned" }]], [{}], [{ status: null }], [{ status: ["planned"] }],
      [...activities, { status: "unknown" }]]) {
      await expect(save({ activities: invalid }), JSON.stringify(invalid)).rejects.toMatchObject({
        cause: { code: "23514", constraint: "trip_activity_status_valid" },
      });
    }
    for (const invalid of [null, "one", [1], [null], [["a"]], ["a", ""], ["  "], [...ids, "extra"]]) {
      await expect(save({ visitedDestinationIds: invalid }), JSON.stringify(invalid)).rejects.toMatchObject({
        cause: { code: "23514", constraint: "trip_visited_ids_valid" },
      });
    }
    await save(null);
  } finally {
    await close();
  }
}, 30_000);
