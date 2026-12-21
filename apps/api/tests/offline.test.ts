import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { offlineSnapshot, session, type Trip } from "@tripsee/shared";
import { memberships, sessions, trips } from "../src/schema.js";
import { startFixture } from "./fixture.js";

test("ongoing offline trips enforce actual membership, privacy and session lifetime", async () => {
  const { app, db, close, requestCode } = await startFixture();
  try {
    async function register(fullName: string) {
      const email = fullName.toLowerCase() + "@example.test";
      const response = await app.inject({ method: "POST", url: "/v1/auth/register",
        payload: { email, code: await requestCode(email), fullName, password: randomUUID(), phone: "+12025550123", gender: "Woman" } });
      return session.parse(response.json());
    }
    const owner = await register("Lee");
    const guest = await register("Taylor");
    const get = (token: string, date = "2028-02-29") => app.inject({
      method: "GET", url: "/v1/offline/trips?date=" + date, headers: { authorization: "Bearer " + token },
    });
    const read = async (token: string, date?: string) => {
      const response = await get(token, date);
      expect(response.statusCode).toBe(200);
      return offlineSnapshot.parse(response.json());
    };
    expect((await get("invalid")).statusCode).toBe(401);
    expect((await get(owner.token, "2028-02-30")).statusCode).toBe(400);
    const trip: Trip = {
      id: "id", currency: "USD", name: "Weekend", destination: "Paris", travelers: 2,
      visibility: "private", createdAt: new Date().toISOString(), createdBy: "Lee",
      members: [{ id: guest.userId, name: "Taylor", role: "admin", contact: "private-contact" }],
      startDate: "2028-02-28", endDate: "2028-02-29", totalDays: 2, budget: "private-budget",
      activities: [{ id: "a", day: 1, category: "Hotel", title: "Check in", status: "completed",
        notes: "Reception upstairs", details: { bookingRef: "private-booking" } }],
      comments: [], media: [], tripExpenses: [], polls: [], likedBy: [],
    };
    const [row] = await db.insert(trips).values({ ownerId: owner.userId, id: trip.id, snapshot: trip, updatedAt: new Date() }).returning();
    const { shareId } = row;
    const actor = { authorization: "Bearer " + owner.token };
    const post = (path: string, payload: object) => app.inject({
      method: "POST", url: "/v1/sharing/" + shareId + "/" + path, headers: actor, payload,
    });
    expect((await post("invitations", { email: "taylor@example.test", role: "admin" })).statusCode).toBe(201);
    expect((await read(guest.token)).trips).toEqual([]);
    expect((await post("polls", { op: "create", poll: { title: "Dinner?", type: "yesno", options: [] } })).statusCode).toBe(200);
    expect((await read(owner.token)).trips[0].ledger.currency).toBe("USD");
    expect((await post("expenses", { revision: 0, change: { op: "settings", budgetMinor: 500, currency: "EUR" } })).statusCode).toBe(200);
    expect((await read(owner.token, "2028-02-27")).trips).toEqual([]);
    expect((await read(owner.token, "2028-03-01")).trips).toEqual([]);
    expect((await read(owner.token, "2028-02-28")).trips[0]).toMatchObject({ role: "owner", trip });
    await db.insert(memberships).values({ shareId, userId: guest.userId, role: "traveler" });
    for (const role of ["traveler", "admin"] as const) {
      await db.update(memberships).set({ role }).where(eq(memberships.shareId, shareId));
      const snapshot = await read(guest.token);
      expect(snapshot.trips).toHaveLength(1);
      expect(snapshot.trips[0]).toMatchObject({ shareId, role, trip: { id: shareId,
        activities: [{ title: "Check in", status: "completed", notes: "Reception upstairs" }] },
        board: { polls: [{ title: "Dinner?" }] }, ledger: { role, actorId: guest.userId, budgetMinor: 500, currency: "EUR" } });
      expect(JSON.stringify(snapshot)).not.toContain("private-");
      const [auth] = await db.select().from(sessions).where(eq(sessions.userId, guest.userId));
      expect(snapshot.expiresAt).toBe(auth.expiresAt.toISOString());
    }
    await db.update(memberships).set({ role: "follower" }).where(eq(memberships.shareId, shareId));
    expect((await read(guest.token)).trips).toEqual([]);
    await db.delete(memberships).where(eq(memberships.shareId, shareId));
    expect((await read(guest.token)).trips).toEqual([]);
    await db.update(trips).set({ snapshot: null }).where(eq(trips.shareId, shareId));
    expect((await read(owner.token)).trips).toEqual([]);
  } finally { await close(); }
}, 30000);
