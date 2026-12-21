import { useEffect, useState } from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import { inboxSchema, offlineSnapshot } from "@tripsee/shared";
import { apiFetch, observeSession, type SessionEvent } from "../api/client";
import { getAuthToken, setAuthToken } from "../api/config";
import type { AccountSession } from "../api/tripsApi";
import { toISODate } from "../core/dateUtils";
import { readSession } from "../startup/sessionStore";
import { clearOffline, readOffline, saveOffline } from "./cache";

export function useOfflineSync(session: AccountSession | undefined, disconnect: (reason: "offline" | "unavailable" | "expired") => void) {
  const [notice, setNotice] = useState("");
  useEffect(() => {
    setNotice("");
    if (!session) return;
    const { token, userId } = session;
    let mounted = true;
    const active = () => mounted && token === getAuthToken();
    const identity = readSession().catch(() => undefined);
    let running = false;
    let pending = false;
    let version = 0;

    function leave(reason: Parameters<typeof disconnect>[0]) {
      if (!active()) return;
      // Immediately disarm sync and delayed native callbacks before React unmounts the editors.
      setAuthToken(null);
      disconnect(reason);
    }

    async function refresh() {
      if (!active()) return;
      if (running) { pending = true; return; }
      running = true;
      const generation = version;
      try {
        const saved = await identity;
        if (!active()) return;
        if (!saved?.offlineKey || saved.token !== token || saved.userId !== userId) {
          setNotice("Offline access needs a saved sign-in.");
          return;
        }
        const data = await apiFetch("/offline/trips", { query: { date: toISODate(new Date()) } });
        if (!active() || generation !== version) return;
        const snapshot = offlineSnapshot.parse(data);
        if (snapshot.userId !== userId) throw new Error("Account changed");
        saveOffline(saved, snapshot);
        setNotice("");
      } catch {
        if (active()) setNotice("Couldn’t refresh offline trips. We’ll retry automatically.");
      } finally {
        running = false;
        if (pending && active()) { pending = false; void refresh(); }
      }
    }

    // Remove revoked memberships immediately, even if the follow-up download fails.
    async function prune(keep: (id: string) => boolean) {
      version++;
      try {
        const saved = await identity;
        if (!active() || !saved || saved.token !== token) return;
        const previous = readOffline(saved);
        if (!previous) return;
        const trips = previous.trips.filter(row => row.role === "owner" || keep(row.shareId));
        if (trips.length !== previous.trips.length) saveOffline(saved, { ...previous, trips });
      } catch { clearOffline(); }
      finally { void refresh(); }
    }

    function completed({ path, method, status, data }: SessionEvent) {
      if (!active()) return;
      if (status === 401) return leave("expired");
      if (status === 0) return leave("unavailable");
      if (path === "/offline/trips") return;
      if (path === "/sharing/inbox" && status === 200) {
        const inbox = inboxSchema.safeParse(data);
        if (inbox.success) {
          const ids = new Set(inbox.data.trips.filter(t => t.role !== "follower").map(t => t.shareId));
          void prune(id => ids.has(id));
        }
        return;
      }
      const shared = /^\/sharing\/([^/]+)\//.exec(path);
      const access = data as { role?: string; canCreate?: boolean } | undefined;
      if (shared && (status === 403 || status === 404 ||
        (method === "DELETE" && status === 204 && path.endsWith("/members/" + userId)) ||
        access?.role === "follower" || access?.canCreate === false)) {
        void prune(id => id !== shared[1]);
        return;
      }
      if (status >= 200 && status < 300 && (path === "/sync/mutations" ||
        (path.startsWith("/sharing/") && method !== "GET"))) void refresh();
    }

    const unsubscribe = observeSession(completed);
    const network = Network.addNetworkStateListener(state => {
      if ((state.isInternetReachable ?? state.isConnected) === false) leave("offline");
    });
    const foreground = AppState.addEventListener("change", state => {
      if (state === "active") void refresh();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refresh();
    }, 60000);
    void refresh();
    return () => {
      mounted = false;
      clearInterval(timer);
      unsubscribe();
      foreground.remove();
      network.remove();
    };
  }, [session, disconnect]);
  return notice;
}
