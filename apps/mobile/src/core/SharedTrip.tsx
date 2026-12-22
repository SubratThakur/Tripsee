import { usePullRefresh } from "../components/usePullRefresh";
import { getAuthToken } from "../api/config";
import { Alert } from "../components/Alert";
import Ionicons from "@expo/vector-icons/Ionicons";
import { GroupPolls } from "./Polls";
import { GroupExpenses } from "./Expenses";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../api/client";
import { sharingApi } from "../api/sharing";
import { createActions, initialState } from "../state/usePersistedAppState";
import { colors, radius, spacing, typography } from "../theme/tokens";
import { AccessPanel } from "./Sharing";
import { PanelButton } from "./PanelControls";
import { ItineraryView } from "./TripWorkspace";
import { receivePlan, type SharedDraft as Draft } from "../state/sharedDraft";

export function SharedTrip({ shareId, currentUserId, onBack }: {
  shareId: string; currentUserId: string; onBack: () => void;
}) {
  const [section, select] = useState("Plan");
  const [draft, setDraft] = useState<Draft>();
  const currentDraft = useRef(draft);
  currentDraft.current = draft;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const session = useRef(getAuthToken());
  const editing = useRef(false);
  const onEditing = useCallback((active: boolean) => { editing.current = active; }, []);
  const attempted = useRef<string | undefined>(undefined);
  const sequence = useRef(0);
  const writing = useRef(false);
  // Reuse itinerary operations in memory only. This outbox never reaches owner sync or storage.
  const actions = useMemo(() => createActions(update => setDraft(old =>
    old && old.role !== "follower" && !old.stale && !old.state.trips[0].itineraryLocked
      ? { ...old, state: update(old.state) } : old)), []);
  const refresh = useCallback(async (mode: "background" | "reload" | { locked: boolean } | Draft) => {
    if (writing.current || !session.current || session.current !== getAuthToken()) return;
    const id = ++sequence.current;
    if (mode !== "background") {
      writing.current = true;
      setBusy(true);
    }
    try {
      const view = typeof mode === "string" ? await sharingApi.view(shareId)
        : "locked" in mode ? await sharingApi.setItineraryLock(shareId, mode.locked)
          : await sharingApi.save(shareId, mode.revision, mode.state.trips[0]);
      if (id !== sequence.current || session.current !== getAuthToken()) return;
      setError("");
      setDraft(old => receivePlan(old, view, initialState,
        mode === "background" && (editing.current || !!old?.state.outbox.length || !!old?.editsDiscarded)));
    } catch (cause) {
      if (id !== sequence.current || session.current !== getAuthToken()) return;
      const status = cause instanceof ApiError ? cause.status : 0;
      if ([401, 403, 404].includes(status)) {
        setDraft(undefined);
        setError("Access changed. Reload or return to shared trips.");
      } else if (status === 409) {
        setDraft(old => old && { ...old, stale: true });
        // Fetch the lock and the current plan immediately after a concurrent save is refused.
        try {
          const view = await sharingApi.view(shareId);
          if (id === sequence.current && session.current === getAuthToken()) setDraft(old => receivePlan(old, view, initialState, true));
        } catch {
          // Editing stays disabled until the plan is refreshed.
        }
      } else {
        setError(status === 400 ? "Check your itinerary changes." : "Couldn’t sync. Check your connection and retry.");
      }
    } finally {
      if (mode !== "background") {
        writing.current = false;
        setBusy(false);
      }
    }
  }, [shareId]);

  const refreshDraft = useCallback(() => {
    const pending = currentDraft.current;
    if (pending?.state.outbox.length && !pending.stale && pending.role !== "follower" &&
        !pending.state.trips[0].itineraryLocked) {
      attempted.current = pending.state.outbox[0].id;
      return refresh(pending);
    }
    return refresh("background");
  }, [refresh]);

  useEffect(() => {
    void refresh("background");
    const sub = AppState.addEventListener("change", state => {
      if (state === "active") void refreshDraft();
    });
    return () => { sequence.current++; sub.remove(); };
  }, [refresh, refreshDraft]);

  const dirty = !!draft?.state.outbox.length;
  useEffect(() => {
    const mutation = draft?.state.outbox[0]?.id;
    if (!draft || !mutation || attempted.current === mutation || draft.stale || busy ||
        draft.role === "follower" || draft.state.trips[0].itineraryLocked) return;
    const save = setTimeout(() => {
      if (writing.current) return;
      attempted.current = mutation;
      void refresh(draft);
    }, 300);
    return () => clearTimeout(save);
  }, [draft, busy, refresh]);

  const pull = usePullRefresh(async () => {
    setRefreshVersion(version => version + 1);
    await refreshDraft();
  });
  function discard(action: () => void) {
    if (!dirty) return action();
    Alert.alert("Discard unsaved edits?", "Your changes are only on this screen.", [
      { text: "Cancel" }, { text: "Discard", style: "destructive", onPress: action },
    ]);
  }
  const trip = draft?.state.trips[0];
  const canManageLock = draft?.role === "owner" || draft?.role === "admin";
  const tabs = draft?.role === "follower" ? ["Plan", "Map", "Polls", "People"] : ["Plan", "Map", "Polls", "Expenses", "People"];
  const visible = tabs.includes(section) ? section : "Plan";
  return <SafeAreaView style={styles.root} testID="shared-plan">
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to alerts" disabled={busy}
        style={styles.icon} onPress={() => discard(onBack)}>
        <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>{trip?.name ?? "Shared trip"}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={draft?.stale ? "Reload" : "Refresh trip"} disabled={busy || pull.refreshing}
        style={styles.icon} onPress={() => draft?.stale ? discard(() => void refresh("reload")) : void pull.refresh()}>
        <Ionicons name="refresh" size={22} color={colors.textPrimary} />
      </Pressable>
      {draft && dirty && !!error && !draft.stale && !trip?.itineraryLocked &&
        <PanelButton primary text="Retry save" disabled={busy} onPress={() => void refresh(draft)} />}
    </View>
    {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.notice}>{error}</Text>}
    {draft && trip ? <>
      <Text accessibilityLiveRegion="polite" style={styles.info}>{trip.destination} · {draft.role === "follower" ? "Read only" : draft.role}
        {busy ? " · Syncing…" : dirty ? <Text style={styles.dirty}> · Unsaved edits</Text> : ""}</Text>
      {draft.stale && <Text style={styles.notice} accessibilityRole="alert" accessibilityLiveRegion="assertive">The plan changed. Review your edits and reload to see the latest version.</Text>}
      {draft.editsDiscarded && <Text style={styles.notice} accessibilityRole="alert" accessibilityLiveRegion="assertive">The itinerary was locked before your edits were saved.</Text>}
      <View style={styles.row}>
        {tabs.map(tab => (
          <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: tab === visible, disabled: busy }}
            disabled={busy} onPress={() => select(tab)}
            style={({ pressed }) => [styles.tab, tab === visible && styles.active, (pressed || busy) && styles.dim]}>
            <Text style={[styles.label, tab === visible && styles.activeLabel]}>{tab}</Text>
          </Pressable>
        ))}
      </View>
      <View pointerEvents={busy ? "none" : "auto"} style={{ flex: 1 }}>
        {visible === "Polls" || visible === "Expenses" ? <ScrollView {...pull.scrollProps} key={visible} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ padding: spacing.lg }}>
          {visible === "Polls" ? <GroupPolls key={shareId} shareId={shareId} refreshVersion={refreshVersion} /> : <GroupExpenses key={shareId} shareId={shareId} refreshVersion={refreshVersion} />}
        </ScrollView> : visible === "People" ? <ScrollView {...pull.scrollProps} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: spacing.lg }}>
          <AccessPanel key={draft.role} shareId={shareId} currentUserId={currentUserId} onLeave={onBack} />
        </ScrollView> : <ItineraryView key={draft.revision + (draft.role === "follower" ? "read" : "edit")} shared trip={trip} actions={actions}
          onRefresh={pull.refresh} onEditing={onEditing}
          onToggleLock={canManageLock ? () => discard(() => void refresh({ locked: !trip.itineraryLocked })) : undefined}
          lockBusy={busy}
          showMap={visible === "Map"} canEdit={draft.role !== "follower" && !draft.stale} />}
      </View>
    </> : !error && <Text style={styles.info}>Loading itinerary…</Text>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  icon: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  row: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, rowGap: spacing.xs },
  tab: { minHeight: 48, minWidth: 48, paddingHorizontal: spacing.sm, justifyContent: "center",
    alignItems: "center", borderBottomWidth: 3, borderColor: "transparent" },
  active: { borderBottomColor: colors.mint, backgroundColor: colors.surfaceMuted,
    borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  label: { color: colors.textSecondary, fontWeight: "600", fontSize: typography.caption },
  activeLabel: { color: colors.mint, fontWeight: "800" },
  dirty: { color: colors.gold },
  dim: { opacity: 0.65 },
  title: { flex: 1, color: colors.textPrimary, fontWeight: "700", fontSize: typography.h3 },
  info: { color: colors.textSecondary, marginHorizontal: spacing.lg },
  notice: { color: colors.warning, marginHorizontal: spacing.lg, marginVertical: spacing.sm },
});
