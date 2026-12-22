import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { appleLoginSchema, deleteAccountSchema, googleLoginSchema, loginSchema, passwordResetSchema, requestCodeSchema, verifiedRegisterSchema } from "@tripsee/shared";
import type { Db } from "./db.js";
import { consumeCode, sendCode, type SignupMail } from "./signup.js";
import type { AppleProvider } from "./apple.js";
import { passwordResetCodes, sessions, signupCodes, users } from "./schema.js";

const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const authLimit = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };

function passwordKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt-v1:${salt}:${(await passwordKey(password, salt)).toString("hex")}`;
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

type Account = Pick<typeof users.$inferSelect, "id" | "profile" | "preferences">;

function publicAccount(account: Account) {
  return { userId: account.id, user: account.profile, preferences: account.preferences };
}

async function createSession(db: Pick<Db, "insert" | "delete">, account: Account) {
  const token = randomBytes(32).toString("hex");
  await db.delete(sessions).where(lte(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({
    tokenHash: digest(token),
    userId: account.id,
    expiresAt: new Date(Date.now() + sessionLifetime),
  });
  return { token, ...publicAccount(account) };
}

const google = new OAuth2Client();
const identity = z.object({
  sub: z.string().min(1).max(255), email: z.email().max(254), email_verified: z.literal(true),
  name: z.string().optional(), hd: z.string().min(1).optional(),
});

const unavailable = { error: { code: "EMAIL_UNAVAILABLE", message: "Verification email unavailable." } };
const taken = { error: { code: "EMAIL_TAKEN", message: "Email already registered." } };

export function authRoutes(app: FastifyInstance, db: Db, mail?: SignupMail, apple?: AppleProvider) {
  app.post("/v1/auth/register/code", authLimit, async (request, reply) => {
    const email = requestCodeSchema.parse(request.body).email.toLowerCase();
    if (!mail) return reply.code(503).send(unavailable);
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) return reply.code(409).send(taken);
    const result = await sendCode(db, mail, email);
    if (result === "failed") return reply.code(503).send(unavailable);
    if (result === "limited") return reply.code(429).send({ error: { code: "CODE_LIMIT", message: "Wait before requesting another code." } });
    return reply.code(204).send();
  });

  app.post("/v1/auth/register", authLimit, async (request, reply) => {
    const { email, password, fullName, gender, phone, code } = verifiedRegisterSchema.parse(request.body);
    if (!mail) return reply.code(503).send(unavailable);
    const result = await db.transaction(async (tx) => {
      if (!await consumeCode(tx, mail.key, email.toLowerCase(), code)) return "invalid";
      const [account] = await tx.insert(users).values({
        email: email.toLowerCase(),
        passwordHash: await hashPassword(password),
        profile: { fullName, authMode: "email", gender, phone: phone?.replace(/[ ()-]/g, "") },
      }).onConflictDoNothing({ target: users.email }).returning();
      return account && createSession(tx, account);
    });
    if (result === "invalid") {
      return reply.code(400).send({ error: { code: "INVALID_CODE", message: "Invalid or expired verification code." } });
    }
    if (!result) return reply.code(409).send(taken);
    return reply.code(201).send(result);
  });

  app.post("/v1/auth/google", authLimit, async (request, reply) => {
    const { idToken } = googleLoginSchema.parse(request.body);
    const audience = process.env.GOOGLE_WEB_CLIENT_ID?.trim();
    if (!audience) return reply.code(503).send({ error: { code: "GOOGLE_DISABLED", message: "Google sign-in unavailable." } });
    const ticket = await google.verifyIdToken({ idToken, audience }).catch(() => undefined);
    const parsed = identity.safeParse(ticket?.getPayload());
    // Invitations use email. Require an address Google currently manages.
    if (!parsed.success || !(parsed.data.hd || parsed.data.email.toLowerCase().endsWith("@gmail.com"))) {
      return reply.code(401).send({ error: { code: "GOOGLE_FAILED", message: "Use a verified Gmail or Google Workspace account." } });
    }
    const { sub, email, name } = parsed.data;
    const normalized = email.toLowerCase();
    const result = await db.transaction(async tx => {
      // Never attach a new provider to an existing account by matching email alone.
      await tx.insert(users).values({
        googleSubject: sub, email: normalized,
        profile: { fullName: (name?.trim() || email.split("@")[0]).slice(0, 100), authMode: "google" },
      }).onConflictDoNothing();
      const [account] = await tx.select().from(users).where(and(eq(users.googleSubject, sub), eq(users.email, normalized)));
      return account && createSession(tx, account);
    });
    if (!result) return reply.code(409).send({ error: { code: "LOGIN_CONFLICT", message: "Use the original sign-in method." } });
    return result;
  });

  app.post("/v1/auth/apple", authLimit, async (request, reply) => {
    const { code, fullName } = appleLoginSchema.parse(request.body);
    if (!apple) return reply.code(503).send({ error: { code: "APPLE_DISABLED", message: "Apple sign-in unavailable." } });
    const identity = await apple.exchange(code).catch(() => undefined);
    if (!identity) return reply.code(401).send({ error: { code: "APPLE_FAILED", message: "Apple sign-in could not be verified." } });
    const result = await db.transaction(async tx => {
      if (identity.email) {
        await tx.insert(users).values({
          appleSubject: identity.subject, email: identity.email,
          profile: { fullName: fullName ?? "Traveler", authMode: "apple" },
        }).onConflictDoNothing();
      }
      // Match only Apple's stable subject. Private relay addresses never link accounts.
      const [account] = await tx.select().from(users).where(eq(users.appleSubject, identity.subject));
      return account && createSession(tx, account);
    });
    if (!result) return reply.code(409).send({ error: { code: "LOGIN_CONFLICT", message: "Use the original sign-in method." } });
    return result;
  });

  app.post("/v1/auth/password/reset/code", authLimit, async (request, reply) => {
    const email = requestCodeSchema.parse(request.body).email.toLowerCase();
    if (!mail) return reply.code(503).send(unavailable);
    const [account] = await db.select({ password: users.passwordHash }).from(users).where(eq(users.email, email));
    if (account?.password) {
      const delivery = await sendCode(db, mail, email, "reset");
      if (delivery === "failed") request.log.warn("Password recovery email delivery failed");
    }
    // Use the same response for missing accounts, social accounts and rejected deliveries.
    return reply.code(204).send();
  });

  app.post("/v1/auth/password/reset", authLimit, async (request, reply) => {
    const { email: enteredEmail, password, code } = passwordResetSchema.parse(request.body);
    if (!mail) return reply.code(503).send(unavailable);
    const email = enteredEmail.toLowerCase();
    const reset = await db.transaction(async tx => {
      const [account] = await tx.select().from(users).where(eq(users.email, email)).for("update");
      if (!account?.passwordHash || !await consumeCode(tx, mail.key, email, code, "reset")) return false;
      await tx.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, account.id));
      await tx.delete(sessions).where(eq(sessions.userId, account.id));
      return true;
    });
    if (!reset) return reply.code(400).send({ error: { code: "INVALID_CODE", message: "Invalid or expired recovery code." } });
    return reply.code(204).send();
  });

  app.post("/v1/auth/login", authLimit, async (request, reply) => {
    const { email, password } = loginSchema.parse(request.body);
    const [account] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
    // Run the same expensive operation even when there is no matching user.
    const [version, salt, stored] = account?.passwordHash?.split(":") ?? ["", "0".repeat(32), ""];
    const key = await passwordKey(password, salt);
    if (!account || version !== "scrypt-v1" || !timingSafeEqual(key, Buffer.from(stored, "hex"))) {
      return reply.code(401).send({ error: { code: "LOGIN_FAILED", message: "Invalid email or password." } });
    }
    const result = await db.transaction(async tx => {
      const [current] = await tx.select().from(users).where(eq(users.id, account.id)).for("update");
      return current?.passwordHash === account.passwordHash ? createSession(tx, current) : undefined;
    });
    if (!result) return reply.code(401).send({ error: { code: "LOGIN_FAILED", message: "Invalid email or password." } });
    return result;
  });
}

export async function authenticate(db: Db, request: FastifyRequest) {
  const token = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.authorization ?? "")?.[1];
  if (!token) return;
  const tokenHash = digest(token);
  const [account] = await db.select({
    expiresAt: sessions.expiresAt,
    id: users.id,
    profile: users.profile,
    preferences: users.preferences,
  }).from(sessions).innerJoin(users, eq(users.id, sessions.userId)).where(and(
    eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())
  ));
  if (account) return { tokenHash, expiresAt: account.expiresAt, account: publicAccount(account) };
}


export async function deleteAccount(db: Db, apple: AppleProvider | undefined, userId: string, body: unknown, reply: FastifyReply) {
  const { appleCode } = deleteAccountSchema.parse(body ?? {});
  const [account] = await db.select().from(users).where(eq(users.id, userId));
  if (!account) return reply.code(204).send();
  if (account.appleSubject) {
    if (!apple) return reply.code(503).send({ error: { code: "APPLE_DISABLED", message: "Apple verification unavailable." } });
    const identity = appleCode && await apple.exchange(appleCode).catch(() => undefined);
    if (!identity || identity.subject !== account.appleSubject) {
      return reply.code(401).send({ error: { code: "APPLE_FAILED", message: "Confirm the Apple account connected to TripSee." } });
    }
    try {
      await apple.revoke(identity.refreshToken);
    } catch {
      return reply.code(503).send({ error: { code: "APPLE_REVOCATION", message: "Could not revoke Apple access. Please try again." } });
    }
  }
  await db.transaction(async tx => {
    await tx.delete(users).where(eq(users.id, account.id));
    await tx.delete(signupCodes).where(eq(signupCodes.email, account.email));
    await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.email, account.email));
  });
  return reply.code(204).send();
}
