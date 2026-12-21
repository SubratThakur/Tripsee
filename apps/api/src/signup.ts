import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, lt, lte, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import type { Db } from "./db.js";
import { signupCodes } from "./schema.js";

export type SignupMail = {
  key: Buffer;
  send: (email: string, code: string) => Promise<void>;
};

export function gmailSender(): SignupMail | undefined {
  const user = process.env.TRIPSEE_GMAIL_USER?.trim();
  const pass = process.env.TRIPSEE_GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const key = process.env.TRIPSEE_OTP_KEY;
  if (!user || !pass || !key || !/^[a-f\d]{64}$/i.test(key)) return;
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
  });
  return {
    key: Buffer.from(key, "hex"),
    async send(email, code) {
      await transport.sendMail({
        from: { name: "TripSee", address: user }, to: { name: "", address: email },
        subject: "Verify your TripSee email",
        text: "Your TripSee signup code is " + code + ". It expires in 10 minutes.\n\n" +
          "Enter this code only in TripSee. Never share it. If you didn’t request it, ignore this email.",
      });
    },
  };
}

const minute = 60_000;
function digest(key: Buffer, email: string, code: string) {
  return createHmac("sha256", key).update(email + "\0" + code).digest();
}

export async function sendCode(db: Db, mail: SignupMail, email: string) {
  const now = Date.now();
  const sentAt = new Date(now);
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const values = { email, digest: digest(mail.key, email, code).toString("hex"),
    sentAt, expiresAt: new Date(now + 10 * minute), attempts: 0 };
  await db.delete(signupCodes).where(lte(signupCodes.windowStart, new Date(now - 60 * minute)));
  // Reserve before contacting SMTP, including across simultaneous API workers.
  const reserved = await db.insert(signupCodes).values({ ...values, windowStart: sentAt })
    .onConflictDoUpdate({
      target: signupCodes.email,
      set: { ...values, sends: sql`${signupCodes.sends} + 1` },
      setWhere: and(lte(signupCodes.sentAt, new Date(now - minute)), lt(signupCodes.sends, 5)),
    }).returning({ email: signupCodes.email });
  if (!reserved.length) return "limited";
  try {
    await mail.send(email, code);
    return "sent";
  } catch {
    // Never expose SMTP details or leave a failed delivery usable.
    await db.update(signupCodes).set({ attempts: 5 }).where(and(eq(signupCodes.email, email), eq(signupCodes.sentAt, sentAt)));
    return "failed";
  }
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export async function consumeCode(tx: Tx, key: Buffer, email: string, code: string) {
  const where = eq(signupCodes.email, email);
  const [pending] = await tx.select().from(signupCodes).where(where).for("update");
  if (!pending || pending.attempts >= 5 || pending.expiresAt.getTime() <= Date.now()) return false;
  if (!timingSafeEqual(Buffer.from(pending.digest, "hex"), digest(key, email, code))) {
    await tx.update(signupCodes).set({ attempts: pending.attempts + 1 }).where(where);
    return false;
  }
  await tx.delete(signupCodes).where(where);
  return true;
}
