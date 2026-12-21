import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { bytesToUtf8, concatBytes, hexToBytes, utf8ToBytes } from "@noble/ciphers/utils";
import { getRandomBytes } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { offlineSnapshot, type OfflineSnapshot, type OfflineTrip } from "@tripsee/shared";
import { API_CONFIG } from "../api/config";
import { tripStatus } from "../core/dateUtils";

type Identity = { baseUrl: string; userId: string; offlineKey?: string };
const file = () => new File(Paths.cache, "tripsee-offline-v1.bin");

// One file per installation. Each sign-in has a fresh key stored only with
// the secure credential. Never reuse the bearer token as an encryption key.
export function clearOffline() {
  try {
    const snapshot = file();
    if (snapshot.exists) snapshot.delete();
  } catch {
    // Removing the session also removes the only usable copy of its key.
  }
}

export function eligibleTrips(snapshot: OfflineSnapshot, userId: string, now: Date) {
  if (snapshot.userId !== userId || Date.parse(snapshot.expiresAt) <= now.getTime()) return [];
  return snapshot.trips.filter(({ role, members, trip, ledger }) =>
    tripStatus(trip, now) === "Live" && ledger.actorId === userId && ledger.role === role &&
    members.some(member => member.userId === userId && member.role === role));
}

/** Choose from already-eligible trips, leaving traveler trips available in the list. */
export function defaultOfflineTrip(trips: OfflineTrip[]) {
  return trips.filter(item => item.role === "owner" || item.role === "admin")
    .sort((a, b) =>
      (b.trip.startDate ?? "").localeCompare(a.trip.startDate ?? "") ||
      Number(b.role === "owner") - Number(a.role === "owner") ||
      a.shareId.localeCompare(b.shareId))[0];
}

export function saveOffline(identity: Identity, snapshot: OfflineSnapshot) {
  if (!identity.offlineKey || identity.baseUrl !== API_CONFIG.baseUrl || identity.userId !== snapshot.userId) return;
  const trips = eligibleTrips(snapshot, identity.userId, new Date());
  if (!trips.length) return clearOffline();
  const nonce = getRandomBytes(24);
  const cipher = xchacha20poly1305(hexToBytes(identity.offlineKey), nonce, utf8ToBytes(identity.baseUrl));
  const content = cipher.encrypt(utf8ToBytes(JSON.stringify({ ...snapshot, trips })));
  file().write(concatBytes(nonce, content));
}

export function readOffline(identity: Identity): OfflineSnapshot | undefined {
  if (!identity.offlineKey || identity.baseUrl !== API_CONFIG.baseUrl) return;
  try {
    const source = file();
    if (!source.exists) return;
    const bytes = source.bytesSync();
    const cipher = xchacha20poly1305(hexToBytes(identity.offlineKey), bytes.slice(0, 24), utf8ToBytes(identity.baseUrl));
    const snapshot = offlineSnapshot.parse(JSON.parse(bytesToUtf8(cipher.decrypt(bytes.subarray(24)))));
    const trips = eligibleTrips(snapshot, identity.userId, new Date());
    if (trips.length) return { ...snapshot, trips };
  } catch {
    // Missing, damaged or superseded snapshots never fall back to the owner's editable cache.
  }
}
