import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, lt, lte, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import type { Db } from "./db.js";
import { passwordResetCodes, signupCodes } from "./schema.js";

type CodePurpose = "signup" | "reset";

export type SignupMail = {
  key: Buffer;
  send: (email: string, code: string, purpose?: CodePurpose) => Promise<void>;
};

function message(code: string, purpose: CodePurpose) {
  const subject = purpose === "reset" ? "Reset your TripSee password" : "Verify your TripSee email";
  const action = purpose === "reset" ? "password reset" : "signup";
  return {
    subject,
    text: `Your TripSee ${action} code is ${code}. It expires in 10 minutes.\n\n` +
      "Enter this code only in TripSee. Never share it. If you didn’t request it, ignore this email.",
  };
}

export function configureVerificationMail(env = process.env): { mail?: SignupMail; issues: string[] } {
  const key = env.TRIPSEE_OTP_KEY?.trim();
  const resendKey = env.TRIPSEE_RESEND_API_KEY?.trim();
  const from = env.TRIPSEE_EMAIL_FROM?.trim();
  const user = env.TRIPSEE_GMAIL_USER?.trim();
  const pass = env.TRIPSEE_GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const issues: string[] = [];
  if (!key) issues.push("TRIPSEE_OTP_KEY is missing");
  else if (!/^[a-f\d]{64}$/i.test(key)) issues.push("TRIPSEE_OTP_KEY must be 64 hexadecimal characters");

  const useGmail = env.TRIPSEE_MAIL_PROVIDER === "gmail" || !(resendKey || from || (!user && !pass));
  if (!useGmail) {
    if (!resendKey) issues.push("TRIPSEE_RESEND_API_KEY is missing");
    if (!from) issues.push("TRIPSEE_EMAIL_FROM is missing");
  } else {
    if (!user) issues.push("TRIPSEE_GMAIL_USER is missing");
    if (!pass) issues.push("TRIPSEE_GMAIL_APP_PASSWORD is missing");
  }
  if (issues.length || !key) return { issues };
  const buffer = Buffer.from(key, "hex");
  if (!useGmail && resendKey && from) return { issues, mail: {
    key: buffer,
    async send(email, code, purpose = "signup") {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + resendKey, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [email], ...message(code, purpose) }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
      if (!response.ok) throw new Error("Email provider rejected delivery");
    },
  } };
  if (!user || !pass) return { issues };
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
  });
  return { issues, mail: {
    key: buffer,
    async send(email, code, purpose = "signup") {
      await transport.sendMail({ from: { name: "TripSee", address: user }, to: email, ...message(code, purpose) });
    },
  } };
}

const minute = 60_000;
function digest(key: Buffer, email: string, code: string, purpose: CodePurpose) {
  const input = email + "\0" + code;
  return createHmac("sha256", key).update(purpose === "reset" ? "reset\0" + input : input).digest();
}

export async function sendCode(db: Db, mail: SignupMail, email: string, purpose: CodePurpose = "signup") {
  const codes = purpose === "reset" ? passwordResetCodes : signupCodes;
  const now = Date.now();
  const sentAt = new Date(now);
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const values = { email, digest: digest(mail.key, email, code, purpose).toString("hex"),
    sentAt, expiresAt: new Date(now + 10 * minute), attempts: 0 };
  await db.delete(codes).where(lte(codes.windowStart, new Date(now - 60 * minute)));
  // Reserve before contacting SMTP, including across simultaneous API workers.
  const reserved = await db.insert(codes).values({ ...values, windowStart: sentAt })
    .onConflictDoUpdate({
      target: codes.email,
      set: { ...values, sends: sql`${codes.sends} + 1` },
      setWhere: and(lte(codes.sentAt, new Date(now - minute)), lt(codes.sends, 5)),
    }).returning({ email: codes.email });
  if (!reserved.length) return "limited";
  try {
    await mail.send(email, code, purpose);
    return "sent";
  } catch {
    // Never expose SMTP details or leave a failed delivery usable.
    await db.update(codes).set({ attempts: 5 }).where(and(eq(codes.email, email), eq(codes.sentAt, sentAt)));
    return "failed";
  }
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export async function consumeCode(tx: Tx, key: Buffer, email: string, code: string, purpose: CodePurpose = "signup") {
  const codes = purpose === "reset" ? passwordResetCodes : signupCodes;
  const where = eq(codes.email, email);
  const [pending] = await tx.select().from(codes).where(where).for("update");
  if (!pending || pending.attempts >= 5 || pending.expiresAt.getTime() <= Date.now()) return false;
  if (!timingSafeEqual(Buffer.from(pending.digest, "hex"), digest(key, email, code, purpose))) {
    await tx.update(codes).set({ attempts: pending.attempts + 1 }).where(where);
    return false;
  }
  await tx.delete(codes).where(where);
  return true;
}
