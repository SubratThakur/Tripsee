import { createRequire } from "node:module";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const require = createRequire(import.meta.url);
const config = require("../app.config.js") as (options: { config: { ios: object; plugins: string[] } }) => {
  ios: { bundleIdentifier: string; usesAppleSignIn: boolean };
};

const build = () => config({ config: { ios: {}, plugins: [] } });

beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_TRIPSEE_VARIANT", "production");
  vi.stubEnv("EXPO_PUBLIC_API_URL", "https://api.tripsee.example/v1");
  vi.stubEnv("EXPO_PUBLIC_PRIVACY_URL", "https://tripsee.example/privacy");
  vi.stubEnv("EXPO_PUBLIC_SUPPORT_URL", "https://tripsee.example/support");
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID", undefined);
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID", undefined);
  vi.stubEnv("EXPO_PUBLIC_APPLE_SIGN_IN", undefined);
});

afterEach(() => vi.unstubAllEnvs());

test("store builds require public links and reject the staging backend", () => {
  expect(build().ios.bundleIdentifier).toBe("com.tripsee.mobile");
  vi.stubEnv("EXPO_PUBLIC_PRIVACY_URL", "");
  expect(build).toThrow("EXPO_PUBLIC_PRIVACY_URL");
  vi.stubEnv("EXPO_PUBLIC_PRIVACY_URL", "https://tripsee.example/privacy");
  vi.stubEnv("EXPO_PUBLIC_API_URL", "https://tripsee-staging-api.onrender.com/v1");
  expect(build).toThrow("staging API");
});

test("Google sign-in on a production iOS build requires the Apple sign-in option", () => {
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID", "123-web.apps.googleusercontent.com");
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID", "123-ios.apps.googleusercontent.com");
  expect(build).toThrow("Apple sign-in");
  vi.stubEnv("EXPO_PUBLIC_APPLE_SIGN_IN", "1");
  expect(build().ios.usesAppleSignIn).toBe(true);
});
