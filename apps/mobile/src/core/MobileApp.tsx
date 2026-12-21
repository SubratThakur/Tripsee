import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Phase1Screen } from "../screens/phase1/Phase1Screen";
import { Phase2Screen } from "../screens/phase2/Phase2Screen";
import { Phase3Screen } from "../screens/phase3/Phase3Screen";
import { Phase4Screen } from "../screens/phase4/Phase4Screen";
import { Phase5Screen } from "../screens/phase5/Phase5Screen";
import { usePersistedAppState } from "../state/usePersistedAppState";
import { colors, spacing, typography } from "../theme/tokens";

const tabs = [
  { key: "p1", label: "P1" },
  { key: "p2", label: "P2" },
  { key: "p3", label: "P3" },
  { key: "p4", label: "P4" },
  { key: "p5", label: "P5" },
] as const;

type TabKey = (typeof tabs)[number]["key"];

export function MobileApp() {
  const [tab, setTab] = useState<TabKey>("p1");
  const { state, actions, isHydrated } = usePersistedAppState();

  const screen = useMemo(() => {
    if (!isHydrated) {
      return (
        <View style={styles.loadingWrap}>
          <Text style={styles.loadingText}>Loading local data...</Text>
        </View>
      );
    }
    switch (tab) {
      case "p1":
        return <Phase1Screen state={state} onSaveUser={actions.saveUser} onAddTrip={actions.addTrip} />;
      case "p2":
        return (
          <Phase2Screen
            state={state}
            onAddItineraryItem={actions.addItineraryItem}
            onAddPoll={actions.addPoll}
            onVote={actions.vote}
          />
        );
      case "p3":
        return (
          <Phase3Screen
            state={state}
            onAddExpense={actions.addExpense}
            onAddLiveActivity={actions.addLiveActivity}
            onUpdateLiveActivityStatus={actions.updateLiveActivityStatus}
          />
        );
      case "p4":
        return <Phase4Screen state={state} onAddMediaItem={actions.addMediaItem} />;
      case "p5":
        return <Phase5Screen state={state} onToggleCheck={actions.toggleQualityCheck} onRefreshSync={actions.refreshLocalSync} />;
      default:
        return null;
    }
  }, [tab, isHydrated, state, actions]);

  return (
    <View style={styles.root}>
      <View style={styles.body}>{screen}</View>
      <View style={styles.tabBar}>
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <Pressable key={item.key} style={[styles.tabButton, active && styles.tabActive]} onPress={() => setTab(item.key)}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1 },
  loadingWrap: { flex: 1, justifyContent: "center", alignItems: "center" },
  loadingText: { color: colors.textSecondary, fontSize: typography.body, fontWeight: "600" },
  tabBar: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    backgroundColor: colors.surface,
  },
  tabButton: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: spacing.sm,
    alignItems: "center",
    backgroundColor: colors.surfaceMuted,
  },
  tabActive: { backgroundColor: colors.primarySoft },
  tabText: { color: colors.textSecondary, fontWeight: "700", fontSize: typography.caption },
  tabTextActive: { color: colors.primary },
});
