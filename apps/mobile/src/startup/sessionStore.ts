import { bytesToHex } from "@noble/ciphers/utils";
import { getRandomBytes } from "expo-crypto";
import { clearOffline } from "../offline/cache";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import { API_CONFIG } from "../api/config";
import type { AccountSession } from "../api/tripsApi";

const key = "tripsee.session.v1";
const marker = "tripsee:session-active";
const savedSession = z.object({
  baseUrl: z.string(),
  userId: z.uuid(),
  offlineKey: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});

// iOS Keychain can outlive an installation. Require a matching local marker
// before using the credential, and never send it to another API environment.
export async function readSession() {
  if (await AsyncStorage.getItem(marker) !== API_CONFIG.baseUrl) return;
  const raw = await SecureStore.getItemAsync(key);
  if (!raw) return;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return; }
  const result = savedSession.safeParse(value);
  if (result.success && result.data.baseUrl === API_CONFIG.baseUrl) return result.data;
}

export async function rememberSession({ token, userId }: AccountSession) {
  const baseUrl = API_CONFIG.baseUrl;
  await AsyncStorage.removeItem(marker);
  clearOffline();
  const offlineKey = bytesToHex(getRandomBytes(32));
  await SecureStore.setItemAsync(key, JSON.stringify({ baseUrl, token, userId, offlineKey }), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  await AsyncStorage.setItem(marker, baseUrl);
}

export async function forgetSession() {
  clearOffline();
  // Either successful removal prevents restoration. Always attempt both.
  const results = await Promise.allSettled([AsyncStorage.removeItem(marker), SecureStore.deleteItemAsync(key)]);
  if (results.every(result => result.status === "rejected")) throw new Error("Unable to clear the saved session");
}
