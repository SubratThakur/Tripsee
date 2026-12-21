import { expect, test } from "vitest";
import { ApiError } from "../src/api/client";
import { googleLoginError } from "../src/core/googleLoginError";

test("Google sign-in distinguishes iOS Keychain failures from API and Android errors", () => {
  const failure = { code: "-2", message: "private details" };
  expect(googleLoginError(failure, "ios")).toContain("Keychain");
  expect(googleLoginError(failure, "ios")).not.toContain(failure.message);
  expect(googleLoginError(failure, "android")).not.toContain("Keychain");
  expect(googleLoginError(new ApiError(409, "conflict"), "ios")).toContain("original sign-in");
});
