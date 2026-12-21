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
  | "interval"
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

/**
 * How long the app must be backgrounded before returning to it triggers a
 * visible feed refresh ("opened after a significant amount of time").
 */
const STALE_REFRESH_MS = 5 * 60 * 1000;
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
 * Triggers (architecture doc):
 *  - fixed interval flush (20s)
 *  - flush on screen change (wired from the app root)
 *  - flush on app background/close, pull on reconnect
 *  - pull-to-refresh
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
  const runningRef = useRef(false);
  const backgroundedAtRef = useRef<number | null>(null);

  const run = useCallback(
    async (_reason: SyncReason, opts?: { pull?: boolean }) => {
      if (runningRef.current) return;
      const current = stateRef.current;
      const token = session.current;
      if (!token || token !== getAuthToken() || !current.user) return;
      const wantPull = opts?.pull ?? true;

      runningRef.current = true;
      setStatus("syncing");
      try {
        // Even a rejected edit needs a full pull to restore the server version.
        // Clear before push so a background-only flush or partial failure is safe.
        if (current.outbox.length) validator.current = undefined;
        const { acceptedMutationIds, serverTime, stale } = await pushOutbox(current);
        if (token !== getAuthToken()) return;
        if (acceptedMutationIds.length && !stale) actions.markSynced(acceptedMutationIds, serverTime);
        // Files remain on-device until object storage is configured.
        if (wantPull || stale) {
          const account = stale ? await tripsApi.me() : undefined;
          if (token !== getAuthToken()) return;
          const result = await pullChanges(validator.current);
          if (token !== getAuthToken()) return;
          if (stale) actions.markSynced(acceptedMutationIds, serverTime);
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
            : "Sync unavailable. We’ll retry automatically.");
      } finally {
        runningRef.current = false;
      }
    },
    [actions]
  );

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

  // Fixed-interval flush.
  useEffect(() => {
    const timer = setInterval(() => run("interval", { pull: true }), API_CONFIG.syncIntervalMs);
    return () => clearInterval(timer);
  }, [run]);

  // App background/close (flush) and reconnect/foreground.
  useEffect(() => {
    const prev = { value: RNAppState.currentState };
    const sub = RNAppState.addEventListener("change", (next: AppStateStatus) => {
      const wasActive = prev.value === "active";
      const goingInactive = next === "background" || next === "inactive";
      if (wasActive && goingInactive) {
        backgroundedAtRef.current = Date.now();
        run("app-background", { pull: false });
      } else if (!wasActive && next === "active") {
        const awayMs = backgroundedAtRef.current ? Date.now() - backgroundedAtRef.current : 0;
        backgroundedAtRef.current = null;
        if (awayMs >= STALE_REFRESH_MS) {
          // Reopened after a significant amount of time: refresh the feed visibly.
          foregroundRefresh("reconnect");
        } else {
          // Retry a missing initial snapshot even on a short switch-away.
          run("reconnect", { pull: !hasPulled });
        }
      }
      prev.value = next;
    });
    return () => sub.remove();
  }, [run, foregroundRefresh, hasPulled]);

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
