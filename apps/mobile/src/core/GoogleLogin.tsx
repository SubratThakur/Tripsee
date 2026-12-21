import React from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography } from "../theme/tokens";
import { googleLoginError } from "./googleLoginError";
import { tripsApi, type AccountSession } from "../api/tripsApi";

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();

// The native module is absent from Expo Go. Defer loading until a configured build.
function loadSdk() {
  if (!webClientId || (Platform.OS === "ios" && !iosClientId) || Platform.OS === "web") return;
  try {
    const sdk = require("@react-native-google-signin/google-signin") as typeof import("@react-native-google-signin/google-signin");
    sdk.GoogleSignin.configure({ webClientId, iosClientId });
    return sdk;
  } catch { return; }
}

const sdk = loadSdk();

export function GoogleLogin({ busy, setBusy, onSuccess, onError }: {
  busy: boolean; setBusy: (value: boolean) => void;
  onSuccess: (session: AccountSession) => Promise<void>; onError: (message: string) => void;
}) {
  if (!sdk) return null;
  const { GoogleSignin, isSuccessResponse } = sdk;
  async function login() {
    if (busy) return;
    setBusy(true);
    onError("");
    try {
      if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();
      if (!isSuccessResponse(response)) return;
      if (!response.data.idToken) throw new Error("Missing ID token");
      await onSuccess(await tripsApi.google(response.data.idToken));
    } catch (error) {
      onError(googleLoginError(error, Platform.OS));
    } finally { setBusy(false); }
  }
  return <>
    <View style={styles.divider} accessible={false}>
      <View style={styles.line} /><Text style={styles.or}>or</Text><View style={styles.line} />
    </View>
    <Pressable testID="auth-google" accessibilityRole="button" accessibilityLabel="Sign in with Google"
      accessibilityState={{ disabled: busy }} disabled={busy} onPress={login}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}>
      <Image accessible={false} source={require("../../assets/google.png")} style={styles.logo} />
      <Text style={styles.label}>Sign in with Google</Text>
    </Pressable>
  </>;
}

const styles = StyleSheet.create({
  divider: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { color: colors.textTertiary, fontSize: typography.caption },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.md,
    minHeight: 52, padding: spacing.md, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.borderStrong, backgroundColor: colors.surface },
  pressed: { backgroundColor: colors.surfaceElevated },
  disabled: { opacity: 0.55 },
  logo: { width: 20, height: 20 },
  label: { color: colors.textPrimary, fontSize: typography.body, fontWeight: "600", flexShrink: 1 },
});
