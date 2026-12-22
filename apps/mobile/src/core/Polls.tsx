import { Alert } from "../components/Alert";
import { PanelButton, VisibilityTabs } from "./PanelControls";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import type { PollBoard, PollChange } from "@tripsee/shared";
import { ApiError } from "../api/client";
import { API_CONFIG, getAuthToken } from "../api/config";
import { pollApi } from "../api/polls";
import { privateBoard } from "../state/privatePolls";
import type { createActions } from "../state/usePersistedAppState";
import type { Trip } from "../state/types";
import { colors, spacing } from "../theme/tokens";
import { PollPanel } from "./PollPanel";

export function GroupPolls({ shareId, refreshVersion = 0 }: { shareId: string; refreshVersion?: number }) {
  const [board, setBoard] = useState<PollBoard>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const session = useRef(getAuthToken());
  const mounted = useRef(false);
  const writing = useRef(false);
  const sequence = useRef(0);

  const request = useCallback(async (change?: PollChange): Promise<boolean> => {
    if (writing.current || !mounted.current || session.current !== getAuthToken()) return false;
    const id = ++sequence.current;
    const active = () => mounted.current && id === sequence.current && session.current === getAuthToken();
    if (change) {
      writing.current = true;
      setBusy(true);
    }
    try {
      const next = change ? await pollApi.change(shareId, change) : await pollApi.get(shareId);
      if (!active()) return false;
      setBoard(next);
      setError("");
      return true;
    } catch (cause) {
      if (!active()) return false;
      const status = cause instanceof ApiError ? cause.status : 0;
      const message = status === 409 ? "Voting has ended. Refresh to see the results."
        : status === 401 ? "Please sign in again."
        : status === 403 || status === 404 ? "Poll or access changed. Refresh to check availability."
        : status === 429 ? "Too many requests. Try again shortly."
        : status === 400 ? "Check the options and deadline. Each trip supports up to 100 shared polls."
        : "Couldn’t reach TripSee. Refresh to check what was saved.";
      if ([401, 403, 404].includes(status)) setBoard(undefined);
      setError(message);
      if (change) Alert.alert("Check shared polls", message);
      return false;
    } finally {
      if (change) {
        writing.current = false;
        if (active()) setBusy(false);
      }
    }
  }, [shareId]);

  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") void request();
    });
    return () => { mounted.current = false; listener.remove(); };
  }, [request]);

  useEffect(() => { void request(); }, [request, refreshVersion]);

  return <View style={styles.stack}>
    <Text style={styles.hint}>Everyone sees the results. Only you see your individual votes.</Text>
    {!!error && <Text style={styles.warning} accessibilityRole="alert" accessibilityLiveRegion="assertive">{error}</Text>}
    <PanelButton id="poll-refresh" disabled={busy} onPress={() => void request()}
      text={busy ? "Updating…" : !board && !error ? "Loading polls…" : "Refresh polls"} />
    {board && <PollPanel board={board} shared busy={busy} onChange={request} />}
  </View>;
}

export function Polls({ trip, currentUser, actions, canEdit, refreshVersion }: {
  trip: Trip; currentUser: string; actions: ReturnType<typeof createActions>; canEdit: boolean; refreshVersion?: number;
}) {
  const [shared, setShared] = useState(false);
  const board = useMemo(() => privateBoard(trip, currentUser, canEdit), [trip, currentUser, canEdit]);
  async function change(item: PollChange) {
    if (!canEdit) return false;
    switch (item.op) {
      case "create": actions.addTripPoll(trip.id, item.poll); break;
      case "vote": actions.voteTripPoll(trip.id, item.id, item.choices); break;
      case "close": actions.closeTripPoll(trip.id, item.id, item.decision, item.decisionNote); break;
      case "delete": actions.deleteTripPoll(trip.id, item.id); break;
    }
    return true;
  }

  return <View style={styles.stack}>
    {API_CONFIG.enabled && <VisibilityTabs feature="polls" shared={shared} onChange={setShared} />}
    {shared ? trip.shareId ? <GroupPolls key={trip.shareId} shareId={trip.shareId} refreshVersion={refreshVersion} />
      : <Text style={styles.hint}>Sync the trip to start a shared poll.</Text> : <>
      {API_CONFIG.enabled && <Text style={styles.hint}>Only you see these polls. Choose Shared to ask your group.</Text>}
      <PollPanel board={board} shared={false} busy={false} onChange={change} />
    </>}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  hint: { color: colors.textSecondary },
  warning: { color: colors.warning },
});
