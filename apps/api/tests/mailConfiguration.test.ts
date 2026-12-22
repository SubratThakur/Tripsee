import { expect, test } from "vitest";
import { configureVerificationMail } from "../src/signup.js";

const key = "a".repeat(64);

test("Resend accepts pasted whitespace and does not expose secret values in diagnostics", () => {
  const config = configureVerificationMail({
    TRIPSEE_OTP_KEY: " " + key + "\n",
    TRIPSEE_RESEND_API_KEY: "fixture-token",
    TRIPSEE_EMAIL_FROM: "TripSee <onboarding@resend.dev>",
  });
  expect(config.issues).toEqual([]);
  expect(config.mail?.key.toString("hex") === key).toBe(true);

  const invalid = configureVerificationMail({ TRIPSEE_OTP_KEY: "private-invalid-value", TRIPSEE_RESEND_API_KEY: "private-api-key" });
  expect(invalid.mail).toBeUndefined();
  expect(invalid.issues).toEqual([
    "TRIPSEE_OTP_KEY must be 64 hexadecimal characters",
    "TRIPSEE_EMAIL_FROM is missing",
  ]);
});

test("partial Resend configuration reports the missing setting instead of falling back to SMTP", () => {
  const fallback = {
    TRIPSEE_OTP_KEY: key, TRIPSEE_GMAIL_USER: "fixture@example.test", TRIPSEE_GMAIL_APP_PASSWORD: "fixture-pass",
  };
  expect(configureVerificationMail(fallback).mail).toBeDefined();
  const config = configureVerificationMail({ ...fallback, TRIPSEE_EMAIL_FROM: "TripSee <onboarding@resend.dev>" });
  expect(config.mail).toBeUndefined();
  expect(config.issues).toEqual(["TRIPSEE_RESEND_API_KEY is missing"]);
});
