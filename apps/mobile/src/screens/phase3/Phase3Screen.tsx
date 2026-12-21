import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AppTopHeader } from "../../components/ui/AppTopHeader";
import { Card, ScreenShell } from "../../components/ui/ScreenShell";
import { AppState } from "../../state/types";
import { colors, spacing, typography } from "../../theme/tokens";

type Props = {
  state: AppState;
  onAddExpense: (expense: { title: string; amount: number; paidBy: string }) => void;
  onAddLiveActivity: (title: string) => void;
  onUpdateLiveActivityStatus: (id: string, status: "completed" | "upcoming" | "skipped") => void;
};

export function Phase3Screen({ state, onAddExpense, onAddLiveActivity, onUpdateLiveActivityStatus }: Props) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [activityTitle, setActivityTitle] = useState("");
  const totals = useMemo(() => state.expenses.reduce((sum, e) => sum + e.amount, 0), [state.expenses]);

  return (
    <ScreenShell>
      <AppTopHeader
        title="Phase 3 - Expenses & Live Trip"
        subtitle="On-trip mode focused on action speed and quick financial clarity."
      />
      <Card>
        <Text style={styles.sectionTitle}>Add Expense</Text>
        <Field label="Expense title" value={title} onChangeText={setTitle} placeholder="Taxi" />
        <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="1200" keyboardType="numeric" />
        <Field label="Paid by" value={paidBy} onChangeText={setPaidBy} placeholder="You" />
        <PrimaryButton
          label="Save Expense"
          onPress={() => {
            const value = Number(amount);
            if (!title.trim() || Number.isNaN(value)) return;
            onAddExpense({ title: title.trim(), amount: value, paidBy: paidBy.trim() || "You" });
            setTitle("");
            setAmount("");
            setPaidBy("");
          }}
        />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Expense Summary</Text>
        <Metric label="Total spend" value={`₹${totals}`} />
        <Metric label="Entries" value={String(state.expenses.length)} tone="success" />
        {state.expenses.map((expense) => (
          <Metric key={expense.id} label={`${expense.title} (${expense.paidBy})`} value={`₹${expense.amount}`} />
        ))}
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Add Live Activity</Text>
        <Field label="Activity title" value={activityTitle} onChangeText={setActivityTitle} placeholder="Sunset Cruise" />
        <PrimaryButton
          label="Add Activity"
          onPress={() => {
            if (!activityTitle.trim()) return;
            onAddLiveActivity(activityTitle.trim());
            setActivityTitle("");
          }}
        />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Live Progress</Text>
        {state.liveActivities.map((item) => (
          <Progress
            key={item.id}
            title={item.title}
            status={item.status}
            onChange={(status) => onUpdateLiveActivityStatus(item.id, status)}
          />
        ))}
      </Card>
    </ScreenShell>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "success" | "warning" }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, tone === "success" && styles.good, tone === "warning" && styles.warn]}>{value}</Text>
    </View>
  );
}

function Progress({
  title,
  status,
  onChange,
}: {
  title: string;
  status: "completed" | "upcoming" | "skipped";
  onChange: (status: "completed" | "upcoming" | "skipped") => void;
}) {
  return (
    <View style={styles.progressWrap}>
      <View style={styles.row}>
        <Text style={styles.label}>{title}</Text>
        <Text style={[styles.badge, status === "completed" && styles.badgeSuccess, status === "skipped" && styles.badgeWarn]}>{status}</Text>
      </View>
      <View style={styles.statusActions}>
        <MiniButton label="Done" onPress={() => onChange("completed")} />
        <MiniButton label="Upcoming" onPress={() => onChange("upcoming")} />
        <MiniButton label="Skip" onPress={() => onChange("skipped")} />
      </View>
    </View>
  );
}

function Field(props: { label: string; value: string; onChangeText: (text: string) => void; placeholder: string; keyboardType?: "default" | "numeric" }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        keyboardType={props.keyboardType}
        placeholderTextColor={colors.textTertiary}
      />
    </View>
  );
}

function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.primaryButton} onPress={onPress}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function MiniButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.miniButton} onPress={onPress}>
      <Text style={styles.miniButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: typography.h3, fontWeight: "700", color: colors.textPrimary, marginBottom: spacing.sm },
  fieldWrap: { marginBottom: spacing.sm, gap: spacing.xs },
  fieldLabel: { color: colors.textSecondary, fontWeight: "600", fontSize: typography.caption },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 1,
    color: colors.textPrimary,
  },
  primaryButton: { backgroundColor: colors.primary, borderRadius: 10, alignItems: "center", paddingVertical: spacing.sm + 2 },
  primaryButtonText: { color: "#fff", fontWeight: "700" },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  progressWrap: { paddingVertical: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  statusActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  miniButton: { backgroundColor: colors.primarySoft, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: 8 },
  miniButtonText: { color: colors.primary, fontSize: typography.caption, fontWeight: "700" },
  label: { color: colors.textSecondary, fontSize: typography.body },
  value: { color: colors.textPrimary, fontWeight: "700" },
  good: { color: colors.success },
  warn: { color: colors.warning },
  badge: { color: colors.primary, fontWeight: "700" },
  badgeSuccess: { color: colors.success },
  badgeWarn: { color: colors.warning },
});
