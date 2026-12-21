import type { Trip } from "@tripsee/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { pushMutations } from "../src/db.js";
import { findSavedPlaces } from "../src/savedPlaces.js";
import { users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

let fixture: Awaited<ReturnType<typeof startFixture>>;
let owner: string;
let other: string;
beforeAll(async () => {
  fixture = await startFixture();
  const accounts = await fixture.db.insert(users).values(["a", "b"].map(name => ({
    email: name + "@example.test", passwordHash: "unused",
    profile: { fullName: name, authMode: "email" as const },
  }))).returning({ id: users.id });
  [owner, other] = accounts.map(account => account.id);
}, 30_000);
afterAll(async () => { await fixture?.close(); });

const stop = { id: "a", name: "Goa", lat: 0, lng: 0, location: "Goa, India" };
const trip: Trip = {
  id: "t", name: "Weekend", destination: stop.name, destinations: [stop],
  visibility: "public", travelers: 1, createdBy: "Lee", createdAt: new Date(0).toISOString(),
  likedBy: [], comments: [], members: [], polls: [], tripExpenses: [], media: [],
  activities: [{ id: "a", title: "Walk", category: "Beach", day: 1, status: "planned",
    location: "Goa Beach", lat: 12, lng: 77 }],
};

test("search respects owner, matches titles and addresses literally, and tracks current versions", async () => {
  const { db } = fixture;
  const base = { entity: "trip", entityId: trip.id } as const;
  const write = (version: number, data: Trip) => pushMutations(db, owner, [{
    ...base, id: String(version), op: "upsert", updatedAt: new Date(version).toISOString(), data,
  }]);
  await write(1, trip);
  expect(await findSavedPlaces(db, other, "goa")).toEqual([]);
  expect(await findSavedPlaces(db, owner, "%")).toEqual([]);
  expect(await findSavedPlaces(db, owner, " GOA ")).toEqual([
    { short: "Goa", label: "Goa, India", lat: 0, lng: 0 },
    { short: "Walk", label: "Goa Beach", lat: 12, lng: 77 },
  ]);
  expect(await findSavedPlaces(db, owner, "walk")).toHaveLength(1);
  await write(2, { ...trip, activities: [] });
  await write(1, trip);
  expect(await findSavedPlaces(db, owner, "walk")).toEqual([]);
  await pushMutations(db, owner, [{
    ...base, id: "3", op: "delete", updatedAt: new Date(3).toISOString(),
  }]);
  expect(await findSavedPlaces(db, owner, "goa")).toEqual([]);
});

test("destination pins require paired geographic numbers and search caps distinct results", async () => {
  const { db } = fixture;
  const insert = (pins: unknown[]) => {
    const data = JSON.stringify({ id: "pins", destination: "Goa", destinations: pins });
    return db.execute(sql`INSERT INTO trips (owner_id, id, snapshot, updated_at)
      VALUES (${other}, 'pins', ${data}::jsonb, now())`);
  };
  for (const invalid of [
    { lat: 0 }, { lng: 0 }, { lat: "5", lng: 10 }, { lat: null, lng: null },
    { lat: 91, lng: 0 }, { lat: 0, lng: -181 },
  ]) {
    await expect(insert([stop, { id: "b", name: "Delhi", ...invalid }])).rejects.toMatchObject({
      cause: { code: "23514", constraint: "trip_destination_pins_valid" },
    });
  }
  await insert([stop, { ...stop, id: "duplicate", location: "Goa coast" }, ...Array.from({ length: 9 }, (_, i) => ({
    id: String(i), name: "Goa " + i, lat: 90, lng: -180 + i,
  }))]);
  const matches = await findSavedPlaces(db, other, "Goa");
  expect(matches).toHaveLength(8);
  expect(new Set(matches.map(pin => pin.short)).size).toBe(8);
});
