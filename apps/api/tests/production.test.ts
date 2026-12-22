import { expect, test } from "vitest";
import { checkProductionEnv } from "../src/production.js";
import { configureVerificationMail } from "../src/signup.js";

const env = {
  TRIPSEE_RUNTIME: "production",
  DATABASE_URL: "postgres://test:fixture@database/tripsee",
  TRIPSEE_RESEND_API_KEY: "fixture-token",
  TRIPSEE_EMAIL_FROM: "TripSee <verify@example.com>",
  TRIPSEE_OTP_KEY: "a".repeat(64),
};

test("production requires configured delivery on a verified domain and a complete Apple configuration", () => {
  expect(() => checkProductionEnv({})).not.toThrow();
  expect(() => checkProductionEnv(env)).not.toThrow();
  expect(() => checkProductionEnv({ ...env, TRIPSEE_RESEND_API_KEY: "" })).toThrow("TRIPSEE_RESEND_API_KEY");
  expect(() => checkProductionEnv({ ...env, TRIPSEE_EMAIL_FROM: "TripSee <onboarding@resend.dev>" })).toThrow("verified sending domain");
  expect(() => checkProductionEnv({ ...env, TRIPSEE_OTP_KEY: "short" })).toThrow("64-character");
  expect(() => checkProductionEnv({ ...env, APPLE_CLIENT_ID: "com.tripsee.mobile" })).toThrow("all Apple sign-in");
});

test("a beta can explicitly enable Gmail delivery without a Resend domain", () => {
  const gmail = {
    TRIPSEE_RUNTIME: "production",
    DATABASE_URL: env.DATABASE_URL,
    TRIPSEE_OTP_KEY: env.TRIPSEE_OTP_KEY,
    TRIPSEE_MAIL_PROVIDER: "gmail",
    TRIPSEE_GMAIL_USER: "example@gmail.com",
    TRIPSEE_GMAIL_APP_PASSWORD: "fixture-app-password",
  };
  expect(() => checkProductionEnv(gmail)).not.toThrow();
  expect(configureVerificationMail(gmail).mail).toBeDefined();
  expect(() => checkProductionEnv({ ...gmail, TRIPSEE_GMAIL_APP_PASSWORD: "" })).toThrow("TRIPSEE_GMAIL_APP_PASSWORD");
});
