import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { accessSchema, createdInvite, inboxSchema, joined, session, type MemberRole, type Trip } from "@tripsee/shared";
import { invitations, trips } from "../src/schema.js";
import { startFixture } from "./fixture.js";

let fixture: Awaited<ReturnType<typeof startFixture>>;
type Actor = { token: string; userId: string; email: string };
let owner: Actor, admin: Actor, guest: Actor, other: Actor;

async function register(fullName: string) {
  const email = fullName.toLowerCase() + "@example.test";
  const result = await fixture.app.inject({
    method: "POST", url: "/v1/auth/register", payload: { email, code: await fixture.requestCode(email), fullName, password: randomUUID(), phone: "+12025550123", gender: "Woman" },
  });
  expect(result.statusCode).toBe(201);
  return { ...session.parse(result.json()), email };
}

beforeAll(async () => {
  fixture = await startFixture();
  [owner, admin, guest, other] = await Promise.all(["Owner", "Admin", "Guest", "Other"].map(register));
}, 30000);
afterAll(async () => { await fixture?.close(); });

async function makeTrip() {
  const snapshot: Trip = {
    id: randomUUID(), name: "Kyoto", destination: "Kyoto", travelers: 1, visibility: "private",
    createdAt: new Date().toISOString(), createdBy: "Owner", likedBy: [], comments: [], members: [],
    activities: [], polls: [], tripExpenses: [], media: [],
  };
  const [row] = await fixture.db.insert(trips).values({
    id: snapshot.id, ownerId: owner.userId, snapshot, updatedAt: new Date(),
  }).returning();
  return row.shareId;
}

function call(actor: Actor, method: "GET" | "POST" | "DELETE" | "PATCH", path: string, payload?: object) {
  return fixture.app.inject({
    method, url: "/v1/sharing/" + path, headers: { authorization: "Bearer " + actor.token }, payload,
  });
}

async function invite(actor: Actor, shareId: string, role: MemberRole, email?: string) {
  const result = await call(actor, "POST", shareId + "/invitations", { role, email });
  expect(result.statusCode).toBe(201);
  return createdInvite.parse(result.json());
}

test("only the recipient can accept a direct invitation, and roles come from membership", async () => {
  const shareId = await makeTrip();
  expect((await fixture.app.inject("/v1/sharing/inbox")).statusCode).toBe(401);
  expect((await call(other, "GET", shareId + "/access")).statusCode).toBe(403);
  expect((await call(owner, "POST", shareId + "/invitations", { role: "owner" })).statusCode).toBe(400);
  expect((await call(owner, "POST", shareId + "/invitations", {
    role: "admin", email: "missing@example.test",
  })).statusCode).toBe(404);
  const { id, token, expiresAt } = await invite(owner, shareId, "traveler", guest.email.toUpperCase());
  const inbox = inboxSchema.parse((await call(guest, "GET", "inbox")).json());
  expect(inbox.invitations).toContainEqual({ id, role: "traveler", name: "Kyoto", expiresAt });
  const access = accessSchema.parse((await call(owner, "GET", shareId + "/access")).json());
  expect(access.invitations).toEqual([{ id, expiresAt, recipient: "Guest", role: "traveler" }]);
  expect((await call(other, "POST", "accept", { id })).statusCode).toBe(404);
  expect((await call(other, "POST", "accept", { token })).statusCode).toBe(403);
  expect((await call(other, "DELETE", "inbox/" + id)).statusCode).toBe(404);
  expect(joined.parse((await call(guest, "POST", "accept", { id })).json())).toEqual({ shareId });
  expect((await call(guest, "POST", "accept", { token })).statusCode).toBe(404);
  const link = await invite(owner, shareId, "admin");
  expect((await call(guest, "POST", "accept", { token: link.token })).statusCode).toBe(409);
  expect((await call(guest, "POST", shareId + "/invitations", { role: "follower" })).statusCode).toBe(403);
  const member = accessSchema.parse((await call(guest, "GET", shareId + "/access")).json());
  expect(member).toEqual({
    role: "traveler", invitations: [], members: [
      { userId: owner.userId, name: "Owner", role: "owner" },
      { userId: guest.userId, name: "Guest", role: "traveler" },
    ],
  });
});

test("declining, revoking or expiring an invitation invalidates its token", async () => {
  const shareId = await makeTrip();
  const direct = await invite(owner, shareId, "follower", guest.email);
  expect((await call(guest, "DELETE", "inbox/" + direct.id)).statusCode).toBe(204);
  const link = await invite(owner, shareId, "admin");
  expect((await call(guest, "DELETE", shareId + "/invitations/" + link.id)).statusCode).toBe(403);
  expect((await call(owner, "DELETE", shareId + "/invitations/" + link.id)).statusCode).toBe(204);
  const expired = await invite(owner, shareId, "traveler", guest.email);
  await fixture.db.update(invitations).set({ expiresAt: new Date(0) }).where(eq(invitations.id, expired.id));
  for (const { token } of [direct, link, expired]) {
    expect((await call(guest, "POST", "accept", { token })).statusCode).toBe(404);
  }
  const inbox = inboxSchema.parse((await call(guest, "GET", "inbox")).json());
  expect(inbox.invitations.some(i => i.id === expired.id)).toBe(false);
});

test("simultaneous redemption grants exactly one membership and requires the secret", async () => {
  const shareId = await makeTrip();
  const { id, token } = await invite(owner, shareId, "follower");
  expect((await call(guest, "POST", "accept", { id })).statusCode).toBe(404);
  const results = await Promise.all([guest, other].map(actor => call(actor, "POST", "accept", { token })));
  expect(results.map(r => r.statusCode).sort()).toEqual([200, 404]);
  const access = accessSchema.parse((await call(owner, "GET", shareId + "/access")).json());
  expect(access.members.map(m => m.role)).toEqual(["owner", "follower"]);
  expect(access.invitations).toEqual([]);
});

test("admins manage non-admins only, demotion cancels links, members can leave", async () => {
  const shareId = await makeTrip();
  const members = shareId + "/members/";
  const promote = await invite(owner, shareId, "admin");
  expect((await call(admin, "POST", "accept", { token: promote.token })).statusCode).toBe(200);
  expect((await call(admin, "POST", shareId + "/invitations", { role: "admin" })).statusCode).toBe(403);
  expect((await call(admin, "DELETE", members + owner.userId)).statusCode).toBe(403);
  const link = await invite(admin, shareId, "follower");
  expect((await call(guest, "POST", "accept", { token: link.token })).statusCode).toBe(200);
  for (const actor of [admin, guest]) {
    expect((await call(actor, "PATCH", members + guest.userId, { role: "admin" })).statusCode).toBe(403);
  }
  expect((await call(admin, "PATCH", members + guest.userId, { role: "traveler" })).statusCode).toBe(204);
  const pending = await invite(admin, shareId, "traveler");
  expect((await call(owner, "PATCH", members + admin.userId, { role: "traveler" })).statusCode).toBe(204);
  expect((await call(other, "POST", "accept", { token: pending.token })).statusCode).toBe(404);
  expect((await call(admin, "DELETE", members + guest.userId)).statusCode).toBe(403);
  expect((await call(guest, "DELETE", members + guest.userId)).statusCode).toBe(204);
  expect((await call(guest, "GET", shareId + "/access")).statusCode).toBe(403);
  expect((await call(owner, "DELETE", members + owner.userId)).statusCode).toBe(403);
});
