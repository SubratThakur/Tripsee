import { Alert } from "../components/Alert";
import { PanelButton, VisibilityTabs } from "./PanelControls";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import type { Ledger, LedgerChange } from "@tripsee/shared";
import { ApiError } from "../api/client";
import { API_CONFIG, getAuthToken } from "../api/config";
import { expenseApi } from "../api/expenses";
import { privateExpense, privateLedger } from "../state/privateExpenses";
import type { Trip } from "../state/types";
import type { createActions } from "../state/usePersistedAppState";
import { colors, spacing } from "../theme/tokens";
import { ExpensePanel } from "./ExpensePanel";

export function GroupExpenses({ shareId, refreshVersion = 0 }: { shareId: string; refreshVersion?: number }) {
  const [ledger, setLedger] = useState<Ledger>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const mounted = useRef(false);
  const session = useRef(getAuthToken());
  const writing = useRef(false);
  const sequence = useRef(0);
  const editing = useRef(false);
  const onEditing = useCallback((active: boolean) => { editing.current = active; }, []);
  const [generation, setGeneration] = useState(0);
  const last = useRef<Ledger | undefined>(undefined);

  const request = useCallback(async (mode: "background" | "reload" | { revision: number; change: LedgerChange; currency: Ledger["currency"] }) => {
    if (writing.current || !mounted.current || session.current !== getAuthToken()) return false;
    const sequenceId = ++sequence.current;
    const active = () => mounted.current && session.current === getAuthToken() && sequence.current === sequenceId;
    if (mode !== "background") {
      writing.current = true;
      setBusy(true);
    }
    try {
      const next = typeof mode === "string" ? await expenseApi.get(shareId)
        : await expenseApi.change(shareId, mode.revision, mode.change, mode.currency);
      if (!active()) return false;
      const previous = last.current;
      const roleChanged = previous && previous.role !== next.role;
      if (mode === "background" && editing.current && previous && !roleChanged) {
        // Keep an open editor bound to the revision from which it was opened.
        if (previous.revision !== next.revision || previous.currency !== next.currency ||
          JSON.stringify(previous.participants) !== JSON.stringify(next.participants)) setStale(true);
      } else {
        if (roleChanged || mode === "reload") setGeneration(value => value + 1);
        last.current = next;
        setLedger(next);
        setStale(false);
        setError("");
      }
      return true;
    } catch (cause) {
      if (!active()) return false;
      const status = cause instanceof ApiError ? cause.status : 0;
      if ([401, 403, 404].includes(status)) {
        setLedger(undefined);
        last.current = undefined;
        setStale(false);
        setError("Shared expenses unavailable. Check your access and sign-in.");
      } else if (status === 409) {
        setStale(true);
        Alert.alert("Expenses changed", "Review your draft and reload the current balances before trying again.");
      } else {
        const detail = cause instanceof ApiError ? (cause.body as { error?: { message?: string } })?.error?.message : undefined;
        const message = detail || "Couldn’t reach TripSee. Refresh to check what was saved.";
        setError(message);
        if (typeof mode !== "string") Alert.alert("Check shared expenses", message);
      }
      return false;
    } finally {
      if (mode !== "background") {
        writing.current = false;
        if (active()) setBusy(false);
      }
    }
  }, [shareId]);

  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") void request("background");
    });
    return () => { mounted.current = false; listener.remove(); };
  }, [request]);
  useEffect(() => { void request("background"); }, [request, refreshVersion]);
  function refresh() {
    if (!editing.current) return void request("reload");
    Alert.alert("Discard this draft?", "Reloading replaces your unsaved form.", [
      { text: "Cancel" }, { text: "Reload", style: "destructive", onPress: () => void request("reload") },
    ]);
  }
  return <View style={styles.stack}>
    <Text style={styles.hint}>{ledger?.role === "traveler"
      ? "You can add expenses and edit your own entries. The owner and admins can edit all entries."
      : "Shared with the owner, admins and travelers. Changes save immediately when online."}</Text>
    {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.warning}>{error}</Text>}
    {stale && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.warning}>Expenses or members changed. Review your draft before reloading.</Text>}
    <PanelButton id="expense-refresh" disabled={busy} onPress={refresh}
      text={busy ? "Updating…" : stale ? "Reload and discard draft" : !ledger && !error ? "Loading expenses…" : "Refresh expenses"} />
    {ledger && <ExpensePanel key={generation} onEditing={onEditing}
      ledger={ledger} shared busy={busy} onChange={change => request({ revision: ledger.revision, change, currency: ledger.currency })} />}
  </View>;
}

export function Expenses({ trip, actions, canEdit, refreshVersion }: {
  trip: Trip; actions: ReturnType<typeof createActions>; canEdit: boolean; refreshVersion?: number;
}) {
  const [shared, setShared] = useState(false);
  const { ledger, invalid } = useMemo(() => privateLedger(trip, canEdit), [trip, canEdit]);
  async function change(item: LedgerChange) {
    if (!canEdit) return false;
    if (item.op === "settings") {
      if (trip.tripExpenses.length && item.currency !== ledger.currency) {
        Alert.alert("Remove existing expenses before changing the trip currency.");
        return false;
      }
      actions.updateTripMeta(trip.id, { currency: item.currency, budget: item.budgetMinor ? (item.budgetMinor / 100).toFixed(2) : undefined });
    } else if (item.op === "delete") {
      actions.deleteTripExpense(trip.id, item.id);
    } else {
      if (item.entry.kind !== "expense") return false;
      const expense = privateExpense(item.entry);
      if (expense.customSplits && Object.prototype.hasOwnProperty.call(expense.customSplits, "__proto__")) {
        Alert.alert("Rename this traveler before using custom shares.");
        return false;
      }
      if (item.op === "add") actions.addTripExpense(trip.id, expense);
      else actions.editTripExpense(trip.id, item.id, expense);
    }
    return true;
  }
  return <View style={styles.stack}>
    {API_CONFIG.enabled && <VisibilityTabs feature="expenses" shared={shared} onChange={setShared} />}
    {shared ? trip.shareId ? <GroupExpenses key={trip.shareId} shareId={trip.shareId} refreshVersion={refreshVersion} />
      : <Text style={styles.hint}>Sync this trip before adding shared expenses.</Text>
      : <>
        <Text style={styles.hint}>Private expenses use names from Travelers. Only you see these entries and this budget.</Text>
        {invalid.map(entry => <View key={entry.id}>
          <Text style={styles.warning}>Excluded from totals and blocking sync. Remove and re-enter {entry.title} ({entry.amount}).</Text>
          {canEdit && <PanelButton text="Remove entry" danger label={`Remove ${entry.title}`} onPress={() =>
            Alert.alert("Remove invalid expense?", entry.title, [{ text: "Cancel" }, { text: "Remove", style: "destructive",
              onPress: () => actions.deleteTripExpense(trip.id, entry.id) }])} />}
        </View>)}
        <ExpensePanel shared={false} ledger={ledger} busy={false} onChange={change} />
      </>}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  hint: { color: colors.textSecondary },
  warning: { color: colors.warning },
});
