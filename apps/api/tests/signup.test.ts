import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { signupCodes, sessions, users } from "../src/schema.js";
import { buildApp } from "../src/app.js";
import { startFixture } from "./fixture.js";

const email = "new@example.test";
const signup = { email, password: randomUUID(), fullName: "Lee", phone: "+12025550123", gender: "Woman" };
const url = "/v1/auth/register";
const method = "POST" as const;

test("only one registration consumes an unexpired code sent to the same address", async () => {
  const { app, db, close, mailbox } = await startFixture();
  try {
    const register = (payload: object) => app.inject({ method, url, payload });
    const sent = await app.inject({ method, url: url + "/code", payload: { email: email.toUpperCase() } });
    expect(sent.statusCode).toBe(204);
    expect(sent.body).toBe("");
    const code = mailbox.get(email)!;
    expect(code).toMatch(/^\d{6}$/);
    const [pending] = await db.select().from(signupCodes);
    expect(pending.digest).not.toBe(code);
    expect((await register(signup)).statusCode).toBe(400);
    expect((await register({ ...signup, code, email: "other@example.test" })).statusCode).toBe(400);
    expect(await db.select().from(users)).toEqual([]);
    expect(await db.select().from(sessions)).toEqual([]);
    const results = await Promise.all([register({ ...signup, code }), register({ ...signup, code })]);
    expect(results.map(r => r.statusCode).sort()).toEqual([201, 400]);
    expect(await db.select().from(signupCodes)).toEqual([]);
    expect(await db.select().from(sessions)).toHaveLength(1);
    expect((await app.inject({ method, url: "/v1/auth/login", payload: { email, password: signup.password } })).statusCode).toBe(200);
  } finally { await close(); }
}, 30000);

test("rate limits, expiry, resend and failed attempts prevent signup", async () => {
  const { app, db, close, requestCode } = await startFixture();
  try {
    const register = (code: string) => app.inject({ method, url, payload: { ...signup, code } });
    const first = await requestCode(email);
    const resend = () => app.inject({ method, url: url + "/code", payload: { email } });
    expect((await resend()).statusCode).toBe(429);
    const past = new Date(Date.now() - 700000);
    await db.update(signupCodes).set({ expiresAt: past, sentAt: past });
    expect((await register(first)).statusCode).toBe(400);
    const second = await requestCode(email);
    const wrong = first === second ? (second === "000000" ? "000001" : "000000") : first;
    for (let i = 0; i < 5; i++) expect((await register(wrong)).statusCode).toBe(400);
    expect((await register(second)).statusCode).toBe(400);
    await db.update(signupCodes).set({ sends: 5, sentAt: past });
    expect((await resend()).statusCode).toBe(429);
    expect(await db.select().from(users)).toEqual([]);
  } finally { await close(); }
}, 30000);

test("unconfigured and failed senders fail closed without exposing delivery details", async () => {
  const { app, db, mail, close } = await startFixture();
  const disabled = buildApp(db);
  const request = { method, url: url + "/code", payload: { email } };
  try {
    expect((await disabled.inject(request)).statusCode).toBe(503);
    let failedCode = "";
    mail.send = async (_, code) => { failedCode = code; throw new Error("private SMTP failure"); };
    const failed = await app.inject(request);
    expect(failed.statusCode).toBe(503);
    expect(failed.body).not.toContain("private");
    expect((await app.inject({ method, url, payload: { ...signup, code: failedCode } })).statusCode).toBe(400);
  } finally { await disabled.close(); await close(); }
}, 30000);
