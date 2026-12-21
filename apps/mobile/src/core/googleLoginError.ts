import { ApiError } from "../api/client";

export function googleLoginError(error: unknown, platform: string) {
  if (error instanceof ApiError) {
    if (error.status === 409) return "This email is already registered. Use your original sign-in method.";
    if (error.status === 401) return "Use a verified Gmail or Google Workspace account.";
    if (error.status === 429) return "Too many attempts. Try again later.";
  }
  // The iOS SDK reports kGIDSignInErrorCodeKeychain as a string across the bridge.
  if (platform === "ios" && error && typeof error === "object" && "code" in error && error.code === "-2") {
    return "Google couldn’t save your sign-in to the iOS Keychain. Use email or contact support.";
  }
  return "Google sign-in is unavailable. Try again or use email.";
}
