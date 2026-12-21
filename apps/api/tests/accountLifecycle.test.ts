import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { session } from "@tripsee/shared";
import { sessions, trips, users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

test("password recovery requires a code, invalidates existing sessions and permits only the new password", async () => {
  const { app, close, mailbox, requestCode } = await startFixture();
  const email = "recovery@example.test";
  const password = randomUUID();
  const post = (path: string, payload: object) => app.inject({ method: "POST", url: "/v1/auth/" + path, payload });
  try {
    const signupCode = await requestCode(email);
    const old = session.parse((await post("register", {
      email, password, code: signupCode, fullName: "Recovery Test", gender: "Prefer not to say", phone: "+14155550123",
    })).json());
    expect((await post("password/reset/code", { email: "missing@example.test" })).statusCode).toBe(204);
    expect(mailbox.has("missing@example.test")).toBe(false);
    expect((await post("password/reset", { email, password: randomUUID(), code: signupCode })).statusCode).toBe(400);
    expect((await post("password/reset/code", { email })).statusCode).toBe(204);
    const data = { email, password: randomUUID(), code: mailbox.get(email)! };
    const [first, second] = await Promise.all([post("password/reset", data), post("password/reset", data)]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([204, 400]);
    expect((await app.inject({ url: "/v1/me", headers: { authorization: "Bearer " + old.token } })).statusCode).toBe(401);
    expect((await post("login", { email, password })).statusCode).toBe(401);
    expect((await post("login", { email, password: data.password })).statusCode).toBe(200);
  } finally {
    await close();
  }
}, 25000);

test("Apple accounts bind to their subject, require fresh authorization for deletion and revoke access before cascading", async () => {
  const exchange = vi.fn(async (code: string) => ({
    subject: code === "other-apple" || code === "same-email" ? "different-subject" : "apple-subject",
    email: code === "returning" ? undefined : "private@privaterelay.appleid.com",
    refreshToken: "apple-refresh-token",
  }));
  const revoke = vi.fn(async (_token: string) => {});
  const { app, db, close } = await startFixture({}, { exchange, revoke });
  const login = (code: string) => app.inject({ method: "POST", url: "/v1/auth/apple", payload: { code, fullName: "Apple Tester" } });
  try {
    const account = session.parse((await login("initial")).json());
    const returning = session.parse((await login("returning")).json());
    expect(account.user.authMode).toBe("apple");
    expect(returning.userId).toBe(account.userId);
    expect((await login("same-email")).statusCode).toBe(409);
    expect((await app.inject({ method: "POST", url: "/v1/auth/password/reset/code", payload: { email: "private@privaterelay.appleid.com" } })).statusCode).toBe(204);
    await db.insert(trips).values({ ownerId: account.userId, id: "owned", updatedAt: new Date() });
    const remove = (appleCode?: string) => app.inject({ method: "DELETE", url: "/v1/me",
      headers: { authorization: "Bearer " + account.token }, payload: { appleCode } });
    expect((await app.inject({ method: "DELETE", url: "/v1/me" })).statusCode).toBe(401);
    expect((await remove()).statusCode).toBe(401);
    expect((await remove("other-apple")).statusCode).toBe(401);
    expect(revoke).not.toHaveBeenCalled();
    revoke.mockRejectedValueOnce(new Error("Apple unavailable"));
    expect((await remove("reauthorize")).statusCode).toBe(503);
    expect(await db.select().from(users).where(eq(users.id, account.userId))).toHaveLength(1);
    expect((await remove("reauthorize-again")).statusCode).toBe(204);
    expect(revoke).toHaveBeenLastCalledWith("apple-refresh-token");
    expect(await db.select().from(users).where(eq(users.id, account.userId))).toHaveLength(0);
    expect(await db.select().from(trips).where(eq(trips.ownerId, account.userId))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, account.userId))).toHaveLength(0);
    expect((await app.inject({ url: "/v1/me", headers: { authorization: "Bearer " + returning.token } })).statusCode).toBe(401);
  } finally {
    await close();
  }
});
