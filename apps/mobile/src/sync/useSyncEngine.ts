import { tripsApi } from "../api/tripsApi";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState as RNAppState, AppStateStatus } from "react-native";
import { API_CONFIG, getAuthToken } from "../api/config";
import { ApiError } from "../api/client";
import { AppState, SyncStatus } from "../state/types";
import { usePersistedAppState } from "../state/usePersistedAppState";
import { pullChanges, pushOutbox } from "./syncService";

type Actions = ReturnType<typeof usePersistedAppState>["actions"];

export type SyncReason =
  | "edit"
  | "screen-change"
  | "manual"
  | "refresh"
  | "app-background"
  | "reconnect";

export type SyncEngine = {
  status: SyncStatus;
  pendingCount: number;
  lastSyncedAt?: string;
  lastError: string | null;
  hasPulled: boolean;
  backendEnabled: boolean;
  /** True during an automatic feed refresh after returning from idle. */
  foregroundRefreshing: boolean;
  /** Flush the outbox (and optionally pull) for the given reason. */
  syncNow: (reason: SyncReason, opts?: { pull?: boolean }) => void;
  /** Pull-to-refresh: push then pull the feed/changes. */
  refresh: () => Promise<void>;
};

/** Minimum time the refresh indicator stays up so it never just flickers. */
const MIN_REFRESH_MS = 650;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Write-behind sync engine.
 *
 * Local demo mode retains the queue without submitting requests.
 * Connected mode pins each mounted engine to its originating session.
 *
 * Saves are triggered by outbox changes. Reads are triggered by navigation,
 * foregrounding, a refresh gesture, or fetching the result of a save.
 */
export function useSyncEngine({ state, actions }: { state: AppState; actions: Actions }): SyncEngine {
  const [hasPulled, setHasPulled] = useState(false);
  const [status, setStatus] = useState<SyncStatus>("idle");
  const [lastError, setLastError] = useState<string | null>(null);
  const [foregroundRefreshing, setForegroundRefreshing] = useState(false);

  const session = useRef(getAuthToken());
  // The validator expires on unmount. A remount always downloads one full snapshot.
  const validator = useRef<string | undefined>(undefined);
  const stateRef = useRef(state);
  stateRef.current = state;
  const queued = useRef(Promise.resolve());
  const acknowledged = useRef(new Set<string>());

  const execute = useCallback(
    async (opts?: { pull?: boolean }) => {
      const latest = stateRef.current;
      const token = session.current;
      if (!token || token !== getAuthToken() || !latest.user) return;
      const current = { ...latest, outbox: latest.outbox.filter(item => !acknowledged.current.has(item.id)) };
      const wantPull = opts?.pull ?? true;

      if (!wantPull && !current.outbox.length) return;
      setStatus("syncing");
      try {
        // Even a rejected edit needs a full pull to restore the server version.
        // Clear before push so a background-only flush or partial failure is safe.
        if (current.outbox.length) validator.current = undefined;
        const { acceptedMutationIds, serverTime, stale } = await pushOutbox(current);
        if (token !== getAuthToken()) return;
        const acknowledge = () => {
          for (const id of acceptedMutationIds) acknowledged.current.add(id);
          if (acceptedMutationIds.length) actions.markSynced(acceptedMutationIds, serverTime);
        };
        if (!stale) acknowledge();
        // Files remain on-device until object storage is configured.
        if (wantPull || stale || acceptedMutationIds.length) {
          const account = stale ? await tripsApi.me() : undefined;
          if (token !== getAuthToken()) return;
          const result = await pullChanges(validator.current);
          if (token !== getAuthToken()) return;
          if (stale) acknowledge();
          if (result) {
            actions.applyPulledTrips(result.changes, account);
            validator.current = result.etag;
            setHasPulled(true);
          }
        }
        setStatus("idle");
        setLastError(stale ? "Newer changes from another device replaced older edits." : null);
      } catch (error) {
        if (token !== getAuthToken()) return;
        setStatus("error");
        setLastError(error instanceof ApiError && error.status === 401
          ? "Session expired. Log out and sign in again to sync."
          : error instanceof ApiError && [400, 413].includes(error.status)
            ? "Some changes couldn’t sync. Check your recent edits and try again."
            : "Sync unavailable. Refresh to try again.");
      }
    },
    [actions]
  );

  const run = useCallback((_reason: SyncReason, opts?: { pull?: boolean }) => {
    const task = queued.current.then(() => execute(opts));
    queued.current = task;
    return task;
  }, [execute]);

  useEffect(() => {
    const pendingIds = new Set(state.outbox.map(item => item.id));
    for (const id of acknowledged.current) {
      if (!pendingIds.has(id)) acknowledged.current.delete(id);
    }
    if (!state.outbox.some(item => !acknowledged.current.has(item.id)) || !session.current) return;
    // Coalesce edits made close together. No work is scheduled while idle.
    const save = setTimeout(() => void run("edit", { pull: false }), 300);
    return () => clearTimeout(save);
  }, [state.outbox, run]);

  const syncNow = useCallback(
    (reason: SyncReason, opts?: { pull?: boolean }) => {
      void run(reason, opts);
    },
    [run]
  );

  const refresh = useCallback(async () => {
    // Keep the pull-to-refresh spinner up for a natural minimum duration.
    await Promise.all([run("refresh", { pull: true }), delay(MIN_REFRESH_MS)]);
  }, [run]);

  // A visible, automatic feed refresh (app open or return-after-idle).
  const foregroundRefresh = useCallback(
    async (reason: SyncReason) => {
      setForegroundRefreshing(true);
      try {
        await Promise.all([run(reason, { pull: true }), delay(MIN_REFRESH_MS)]);
      } finally {
        setForegroundRefreshing(false);
      }
    },
    [run]
  );

  useEffect(() => {
    let previous = RNAppState.currentState;
    const sub = RNAppState.addEventListener("change", (next: AppStateStatus) => {
      if (previous === "active" && next !== "active") void run("app-background", { pull: false });
      if (previous !== "active" && next === "active") void foregroundRefresh("reconnect");
      previous = next;
    });
    return () => sub.remove();
  }, [run, foregroundRefresh]);

  return {
    status: status === "idle" && state.outbox.length ? "pending" : status,
    pendingCount: state.outbox.length,
    lastSyncedAt: state.lastSyncedAt,
    lastError,
    hasPulled,
    backendEnabled: API_CONFIG.enabled,
    foregroundRefreshing,
    syncNow,
    refresh,
  };
}
