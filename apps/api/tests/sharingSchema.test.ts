import { eq, sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { invitations, memberships, trips, users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

test("Postgres enforces sharing keys, revision bounds, roles and cascading revocation", async () => {
  const { db, close } = await startFixture();
  try {
    const [owner, guest] = await db.insert(users).values(["Lee", "Kim"].map(fullName => ({
      email: fullName.toLowerCase() + "@example.test", passwordHash: "unused",
      profile: { fullName, authMode: "email" as const },
    }))).returning();
    const [trip, other] = await db.insert(trips).values([owner, guest].map(user => ({
      ownerId: user.id, id: "same-client-id", updatedAt: new Date(),
    }))).returning();
    const { shareId } = trip;
    expect(shareId).not.toEqual(other.shareId);
    expect(trip).toMatchObject({ revision: 1, collabRevision: 0 });
    const unique = { cause: { code: "23505" } };
    const invalid = { cause: { code: "23514" } };
    await expect(db.update(trips).set({ shareId }).where(eq(trips.shareId, other.shareId)))
      .rejects.toMatchObject(unique);
    for (const patch of [{ revision: 0 }, { collabRevision: -1 }]) {
      await expect(db.update(trips).set(patch).where(eq(trips.shareId, shareId)))
        .rejects.toMatchObject(invalid);
    }

    const member = { shareId, userId: guest.id, role: "traveler" as const };
    await db.insert(memberships).values(member);
    await expect(db.insert(memberships).values({ ...member, role: "admin" })).rejects.toMatchObject(unique);
    await expect(db.execute(sql`UPDATE memberships SET role = 'owner'`)).rejects.toMatchObject(invalid);

    const invite = {
      shareId, createdBy: owner.id, role: "follower" as const,
      tokenHash: "link", expiresAt: new Date(Date.now() + 60_000),
    };
    const [link, direct] = await db.insert(invitations).values([
      invite, { ...invite, tokenHash: "direct", recipientId: guest.id },
    ]).returning();
    expect(link.recipientId).toBeNull();
    expect(direct.expiresAt).toEqual(invite.expiresAt);
    await expect(db.insert(invitations).values(invite)).rejects.toMatchObject(unique);
    await expect(db.insert(invitations).values({ ...invite, tokenHash: " " })).rejects.toMatchObject(invalid);
    await expect(db.execute(sql`UPDATE invitations SET role = 'owner'`)).rejects.toMatchObject(invalid);

    await db.delete(users).where(eq(users.id, guest.id));
    expect(await db.select().from(memberships)).toEqual([]);
    expect(await db.select().from(invitations)).toEqual([link]);
    await db.delete(trips).where(eq(trips.shareId, shareId));
    expect(await db.select().from(invitations)).toEqual([]);
    await expect(db.insert(invitations).values(invite)).rejects.toMatchObject({ cause: { code: "23503" } });
  } finally {
    await close();
  }
}, 30_000);
