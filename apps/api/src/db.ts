import { createHash } from "node:crypto";
import { and, inArray, asc, desc, eq, isNull, lte, or, sql, type SQLWrapper } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { SyncItem } from "@tripsee/shared";
import * as schema from "./schema.js";

const { trips, users } = schema;
export type Db = NodePgDatabase<typeof schema>;

const itineraryFields = [
  "activities", "destination", "destinations", "visitedDestinationIds",
  "startDate", "endDate", "totalDays", "routeMode",
] as const satisfies readonly (keyof NonNullable<typeof trips.$inferSelect.snapshot>)[];

// Media is editable, but its assigned days can also determine the visible plan length.
function itineraryExtent(snapshot: SQLWrapper) {
  return sql`GREATEST(1, (${snapshot}->>'totalDays')::int, (
    SELECT max((entry->>'day')::int)
    FROM jsonb_array_elements((${snapshot}->'activities') || (${snapshot}->'media')) entry
  ))`;
}

export function connect(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
  });
  return { db: drizzle(pool, { schema }), pool };
}

export async function pushMutations(db: Db, ownerId: string, items: SyncItem[]) {
  const applied = await db.transaction(async (tx) => {
    const accepted = new Set<string>();
    const rows: (typeof trips.$inferInsert)[] = [];
    for (const item of items) {
      const updatedAt = new Date(item.updatedAt);
      if (item.entity === "trip") {
        rows.push({
          ownerId, id: item.entityId, updatedAt,
          snapshot: item.op === "delete" ? null : { ...item.data, updatedAt: updatedAt.toISOString() },
        });
        continue;
      }

      const version = item.entity === "user" ? users.profileUpdatedAt : users.preferencesUpdatedAt;
      const [changed] = await tx.update(users).set(item.entity === "user"
        ? { profile: sql`jsonb_set(${JSON.stringify(item.data)}::jsonb, '{authMode}', ${users.profile}->'authMode')`, profileUpdatedAt: updatedAt }
        : { preferences: item.data, preferencesUpdatedAt: updatedAt }
      ).where(and(
        eq(users.id, ownerId),
        or(isNull(version), lte(version, updatedAt)),
      )).returning({ id: users.id });
      if (changed) accepted.add(item.id);
    }

    if (rows.length) {
      // Lock overlapping trip keys in a consistent order across concurrent batches.
      rows.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      const bases = items.flatMap(item => item.entity === "trip" ?
        [sql`WHEN ${item.entityId} THEN ${item.op === "upsert" ? item.baseRevision ?? 0 : 0}::integer`] : []);
      const changed = await tx.insert(trips).values(rows).onConflictDoUpdate({
        target: [trips.ownerId, trips.id],
        set: { revision: sql`${trips.revision} + 1`, snapshot: sql`excluded.snapshot`, updatedAt: sql`excluded.updated_at` },
        // Deletion wins ties. Retrying an old upsert must never restore a deleted trip.
        // A cached legacy client must not silently replace an upgraded route with one string.
        setWhere: sql`(excluded.snapshot IS NULL OR
            (CASE excluded.id ${sql.join(bases, sql` `)} END) BETWEEN ${trips.collabRevision} AND ${trips.revision})
          AND (excluded.snapshot IS NULL OR ${trips.snapshot}->'destinations' IS NULL
            OR excluded.snapshot->'destinations' IS NOT NULL)
          AND (excluded.snapshot IS NULL OR ${trips.snapshot}->'visitedDestinationIds' IS NULL
            OR excluded.snapshot->'visitedDestinationIds' IS NOT NULL)
          AND (excluded.snapshot IS NULL OR NOT ${trips.itineraryLocked} OR (
            ${sql.join(itineraryFields.map(field =>
              sql`(${trips.snapshot}->${field}::text) IS NOT DISTINCT FROM (excluded.snapshot->${field}::text)`
            ), sql` AND `)}
            AND (${trips.snapshot}->'media' = excluded.snapshot->'media'
              OR ${itineraryExtent(trips.snapshot)} = ${itineraryExtent(sql`excluded.snapshot`)})
          ))
          AND (${trips.updatedAt} < excluded.updated_at OR
            (${trips.updatedAt} = excluded.updated_at AND
             (${trips.snapshot} IS NOT NULL OR excluded.snapshot IS NULL)))`,
      }).returning({ id: trips.id, shareId: trips.shareId, deleted: isNull(trips.snapshot) });
      const deleted = changed.filter(row => row.deleted).map(row => row.shareId);
      if (deleted.length) {
        await tx.delete(schema.groupPolls).where(inArray(schema.groupPolls.shareId, deleted));
        await tx.delete(schema.expenseLedgers).where(inArray(schema.expenseLedgers.shareId, deleted));
        await tx.delete(schema.invitations).where(inArray(schema.invitations.shareId, deleted));
        await tx.delete(schema.memberships).where(inArray(schema.memberships.shareId, deleted));
      }
      const changedIds = new Set(changed.map((row) => row.id));
      for (const item of items) {
        if (item.entity === "trip" && changedIds.has(item.entityId)) accepted.add(item.id);
      }
    }
    return accepted;
  });
  return {
    accepted: items.filter((item) => applied.has(item.id)).map((item) => item.id),
    rejected: items.filter((item) => !applied.has(item.id)).map(({ id }) => ({ id, reason: "stale" })),
    serverTime: new Date().toISOString(),
  };
}

export async function pullChanges(db: Db, ownerId: string) {
  const rows = await db.select({ id: trips.id, shareId: trips.shareId, revision: trips.revision,
    itineraryLocked: trips.itineraryLocked, snapshot: trips.snapshot }).from(trips)
    .where(eq(trips.ownerId, ownerId)).orderBy(desc(trips.updatedAt), asc(trips.id));
  const snapshot = {
    revisions: rows.flatMap(({ snapshot, ...meta }) => snapshot ? [meta] : []),
    trips: rows.flatMap(({ snapshot }) => snapshot ? [snapshot] : []),
    deletedTripIds: rows.filter(({ snapshot }) => snapshot === null).map(({ id }) => id),
  };
  // The weak validator covers the entire account-scoped representation except
  // serverTime, which is informational and changes even when the data does not.
  const digest = createHash("sha256").update(ownerId).update(JSON.stringify(snapshot)).digest("base64url");
  return { etag: `W/"${digest}"`, data: { ...snapshot, serverTime: new Date().toISOString() } };
}
