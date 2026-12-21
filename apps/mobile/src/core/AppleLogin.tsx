import React, { useEffect, useState } from "react";
import * as AppleAuthentication from "expo-apple-authentication";
import { ApiError } from "../api/client";
import { tripsApi, type AccountSession } from "../api/tripsApi";

export async function authorizeApple() {
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
  });
  if (!credential.authorizationCode) throw new Error("Missing Apple authorization code");
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(" ").trim();
  return { code: credential.authorizationCode, fullName: name.slice(0, 100) || undefined };
}

export function appleCancelled(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ERR_REQUEST_CANCELED";
}

export function AppleLogin({ busy, setBusy, onSuccess, onError }: {
  busy: boolean; setBusy: (busy: boolean) => void;
  onSuccess: (session: AccountSession) => Promise<void>; onError: (message: string) => void;
}) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_APPLE_SIGN_IN !== "1") return;
    let mounted = true;
    void AppleAuthentication.isAvailableAsync().then(ok => { if (mounted) setAvailable(ok); }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  if (!available) return null;

  async function signIn() {
    if (busy) return;
    setBusy(true);
    onError("");
    try {
      await onSuccess(await tripsApi.apple(await authorizeApple()));
    } catch (error) {
      if (!appleCancelled(error)) {
        onError(error instanceof ApiError && error.status === 409
          ? "Use your original sign-in method for this email."
          : "Apple sign-in is unavailable. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }
  return <AppleAuthentication.AppleAuthenticationButton
    buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
    buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
    cornerRadius={12} style={{ width: "100%", height: 48, opacity: busy ? 0.65 : 1 }}
    onPress={() => void signIn()} />;
}
