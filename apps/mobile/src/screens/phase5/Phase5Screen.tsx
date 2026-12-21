import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AppTopHeader } from "../../components/ui/AppTopHeader";
import { Card, ScreenShell } from "../../components/ui/ScreenShell";
import { AppState } from "../../state/types";
import { colors, spacing, typography } from "../../theme/tokens";

type Props = {
  state: AppState;
  onToggleCheck: (id: string) => void;
  onRefreshSync: () => void;
};

export function Phase5Screen({ state, onToggleCheck, onRefreshSync }: Props) {
  return (
    <ScreenShell>
      <AppTopHeader
        title="Phase 5 - Quality & Diagnostics"
        subtitle="Launch readiness utilities for reliability, settings clarity, and support."
      />
      <Card>
        <Text style={styles.sectionTitle}>Quality Checklist</Text>
        {state.qualityChecks.map((check) => (
          <Check key={check.id} item={check.label} ok={check.done} onPress={() => onToggleCheck(check.id)} />
        ))}
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Settings & Diagnostics</Text>
        <Detail label="App theme" value={state.diagnostics.theme} />
        <Detail label="Sync mode" value={state.diagnostics.syncMode} />
        <Detail label="Build flavor" value={state.diagnostics.buildFlavor} />
        <Detail label="Last local sync" value={state.diagnostics.lastLocalSync} />
        <Pressable style={styles.refreshButton} onPress={onRefreshSync}>
          <Text style={styles.refreshText}>Refresh Local Sync Timestamp</Text>
        </Pressable>
      </Card>
    </ScreenShell>
  );
}

function Check({ item, ok = false, onPress }: { item: string; ok?: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <Text style={[styles.dot, ok && styles.dotOk]}>{ok ? "●" : "○"}</Text>
      <Text style={styles.item}>{item}</Text>
    </Pressable>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: typography.h3, fontWeight: "700", color: colors.textPrimary, marginBottom: spacing.sm },
  row: { flexDirection: "row", gap: spacing.sm, paddingVertical: spacing.xs },
  dot: { color: colors.textTertiary, fontSize: 12, marginTop: 4 },
  dotOk: { color: colors.success },
  item: { color: colors.textPrimary, fontSize: typography.body, flex: 1, lineHeight: 21 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm, borderBottomColor: colors.border, borderBottomWidth: 1 },
  detailLabel: { color: colors.textSecondary },
  detailValue: { color: colors.textPrimary, fontWeight: "600" },
  refreshButton: {
    marginTop: spacing.sm,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
  refreshText: { color: colors.primary, fontWeight: "700" },
});
