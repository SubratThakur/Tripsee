import type { Place } from "@tripsee/shared";
import { sql } from "drizzle-orm";
import type { Db } from "./db.js";
import { trips } from "./schema.js";

// Read the live owner snapshots so edits and deletions require no secondary index maintenance.
export async function findSavedPlaces(db: Db, ownerId: string, q: string): Promise<Place[]> {
  const term = q.trim();
  if (!term) return [];
  const result = await db.execute<Place>(sql`
    WITH pins AS (
      SELECT coalesce(pin->>'name', pin->>'title') AS short,
        coalesce(nullif(trim(pin->>'location'), ''), pin->>'name', pin->>'title') AS label,
        (pin->>'lat')::float8 AS lat, (pin->>'lng')::float8 AS lng
      FROM ${trips}
      CROSS JOIN LATERAL jsonb_array_elements(
        coalesce(${trips.snapshot}->'destinations', '[]'::jsonb) ||
        coalesce(${trips.snapshot}->'activities', '[]'::jsonb)
      ) AS pin
      WHERE ${trips.ownerId} = ${ownerId} AND ${trips.snapshot} IS NOT NULL
        AND jsonb_typeof(pin->'lat') = 'number' AND jsonb_typeof(pin->'lng') = 'number'
    ), matches AS (
      SELECT DISTINCT ON (lat, lng) short, label, lat, lng FROM pins
      WHERE lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180
        AND (strpos(lower(short), lower(${term})) > 0 OR strpos(lower(label), lower(${term})) > 0)
      ORDER BY lat, lng, short, label
    )
    SELECT * FROM matches
    ORDER BY short, label, lat, lng
    LIMIT 8
  `);
  return result.rows;
}
