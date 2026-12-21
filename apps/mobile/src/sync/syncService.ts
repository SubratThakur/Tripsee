import { API_CONFIG, getAuthToken } from "../api/config";
import { changes } from "@tripsee/shared";
import { conditionalGet } from "../api/client";
import { SyncItem, tripsApi } from "../api/tripsApi";
import { AppState, Trip } from "../state/types";

export type PendingMedia = { tripId: string; mediaId: string; uri: string };

/**
 * Expands the coalesced outbox into concrete, ordered sync items,
 * attaching the current entity snapshot for each pending change.
 * (Coalescing already happened when the mutation was queued, so this
 * always reflects the latest local state = last-write-wins.)
 */
export function buildPushItems(state: AppState): SyncItem[] {
  const ordered = [...state.outbox].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const items: SyncItem[] = [];
  for (const m of ordered) {
    let baseRevision: number | undefined;
    let data: unknown;
    let updatedAt = m.createdAt;
    if (m.entity === "trip") {
      const trip = state.trips.find((t) => t.id === m.entityId);
      if (m.op === "upsert") {
        if (!trip) continue; // deleted locally before sync
        const { shareId, revision, itineraryLocked, ...snapshot } = trip;
        baseRevision = revision;
        data = snapshot;
        updatedAt = trip.updatedAt ?? m.createdAt;
      }
    } else if (m.entity === "user") {
      data = state.user;
    } else if (m.entity === "preferences") {
      data = state.preferences;
    }
    items.push({ id: m.id, entity: m.entity, op: m.op, entityId: m.entityId, updatedAt, data, baseRevision });
  }
  return items;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Pushes the outbox to the backend in ordered batches and returns the
 * mutation ids the server accepted (so the caller can clear them).
 * Throws `ApiDisabledError` (from `apiFetch`) when the backend is off,
 * in which case the outbox is left intact.
 */
export async function pushOutbox(state: AppState): Promise<{ acceptedMutationIds: string[]; serverTime?: string; stale?: boolean }> {
  const session = getAuthToken();
  const items = buildPushItems(state);
  if (items.length === 0) return { acceptedMutationIds: [] };

  const accepted: string[] = [];
  let stale = false;
  let serverTime: string | undefined;
  for (const batch of chunk(items, API_CONFIG.batchSize)) {
    // Never submit a subsequent batch with another account’s credentials.
    if (!session || session !== getAuthToken()) throw new Error("Session changed");
    const res = await tripsApi.pushMutations(batch);
    for (const item of res.rejected) {
      if (item.reason !== "stale") throw new Error("Changes were rejected");
      stale = true;
      accepted.push(item.id);
    }
    accepted.push(...res.accepted);
    serverTime = res.serverTime;
  }
  return { acceptedMutationIds: accepted, serverTime, stale };
}

/** Fetches the remote feed (feed data is remote-first, not local seed). */
export async function pullFeed(query?: string): Promise<Trip[]> {
  const res = await tripsApi.fetchFeed({ query });
  return res.trips;
}

/** An unchanged pull needs no reconciliation or local storage write. */
export async function pullChanges(etag?: string) {
  const result = await conditionalGet("/sync/changes", etag);
  if (result) return { changes: changes.parse(result.data), etag: result.etag };
}

/** Media files that still live only on-device and need uploading to storage. */
export function collectPendingMedia(state: AppState): PendingMedia[] {
  const pending: PendingMedia[] = [];
  for (const trip of state.trips) {
    for (const m of trip.media) {
      if (m.type === "photo" && m.uri && !m.remoteUrl) {
        pending.push({ tripId: trip.id, mediaId: m.id, uri: m.uri });
      }
    }
  }
  return pending;
}

/**
 * Uploads on-device media files to object storage and returns the
 * resulting remote URLs so callers can persist them locally.
 */
export async function uploadPendingMedia(
  state: AppState
): Promise<{ tripId: string; mediaId: string; remoteUrl: string }[]> {
  const pending = collectPendingMedia(state);
  const results: { tripId: string; mediaId: string; remoteUrl: string }[] = [];
  for (const item of pending) {
    const form = new FormData();
    form.append("mediaId", item.mediaId);
    form.append("file", {
      uri: item.uri,
      name: `${item.mediaId}.jpg`,
      type: "image/jpeg",
    } as unknown as Blob);
    const res = await tripsApi.uploadMedia(item.tripId, form);
    results.push({ tripId: item.tripId, mediaId: item.mediaId, remoteUrl: res.remoteUrl });
  }
  return results;
}
