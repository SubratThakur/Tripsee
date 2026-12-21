import React, { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography } from "../theme/tokens";

export function Disclosure({ title, id, children, initialOpen = false, summary }: React.PropsWithChildren<{
  title: string; id: string; initialOpen?: boolean; summary?: string;
}>) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <View>
      <Pressable testID={id} accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(value => !value)}
        style={({ pressed }) => [styles.disclosure, pressed && styles.dim]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.disclosureTitle}>{title}</Text>
          {!open && !!summary && <Text style={styles.summary}>{summary}</Text>}
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.textSecondary} />
      </Pressable>
      {open && <View style={styles.content}>{children}</View>}
    </View>
  );
}

export function SheetHeader({ title, cancel, save, disabled, cancelId, saveId, action }: {
  title: string; cancel: () => void; save: () => void; disabled?: boolean;
  cancelId: string; saveId: string; action: string;
}) {
  return (
    <View style={styles.toolbar}>
      <Pressable testID={cancelId} accessibilityRole="button" onPress={cancel}
        style={({ pressed }) => [styles.tool, pressed && styles.dim]}>
        <Text style={styles.cancel}>Cancel</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.sheetTitle}>{title}</Text>
      <Pressable testID={saveId} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
        onPress={save} style={({ pressed }) => [styles.tool, (pressed || disabled) && styles.dim]}>
        <Text style={styles.save}>{action}</Text>
      </Pressable>
    </View>
  );
}

export function PanelButton({ text, onPress, id, label, disabled, selected, danger, primary }: {
  text: string;
  onPress: () => void;
  id?: string;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
  danger?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label ?? text}
      accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, primary && styles.primary, selected && styles.selected,
        (pressed || (disabled && !selected)) && styles.dim]}>
      <Text style={[styles.action, primary && styles.primaryLabel, selected && styles.selectedLabel, danger && styles.danger]}>
        {selected ? "✓ " : ""}{text}
      </Text>
    </Pressable>
  );
}

export function VisibilityTabs({ feature, shared, onChange }: {
  feature: "expenses" | "polls";
  shared: boolean;
  onChange: (shared: boolean) => void;
}) {
  return (
    <View style={styles.tabs}>
      {["Private", "Shared"].map(label => {
        const selected = shared === (label === "Shared");
        return (
          <Pressable key={label} testID={feature + "-" + label.toLowerCase()} accessibilityRole="tab"
            accessibilityLabel={label + " " + feature} accessibilityState={{ selected }}
            onPress={() => onChange(label === "Shared")}
            style={({ pressed }) => [styles.tab, selected && styles.selected, pressed && styles.dim]}>
            <Text style={[styles.action, selected && styles.selectedLabel]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    flexWrap: "wrap", columnGap: spacing.sm, paddingBottom: spacing.sm },
  tool: { minWidth: 48, minHeight: 48, justifyContent: "center" },
  cancel: { color: colors.textSecondary, fontSize: typography.body },
  save: { color: colors.mint, fontSize: typography.body, fontWeight: "700", textAlign: "right" },
  sheetTitle: { flexShrink: 1, textAlign: "center", color: colors.textPrimary, fontSize: typography.h3, fontWeight: "700" },
  disclosure: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, paddingVertical: spacing.sm },
  disclosureTitle: { color: colors.textPrimary, fontSize: typography.body, fontWeight: "600" },
  summary: { color: colors.textSecondary, fontSize: typography.caption, marginTop: spacing.xs },
  content: { gap: spacing.md, paddingVertical: spacing.sm },
  button: {
    minHeight: 48, minWidth: 48, maxWidth: "100%", justifyContent: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.sm, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.borderStrong,
  },
  action: { color: colors.textPrimary, fontWeight: "700", fontSize: typography.body, textAlign: "center" },
  primary: { borderColor: colors.primary, backgroundColor: colors.primary },
  primaryLabel: { color: colors.onImage },
  tabs: { flexDirection: "row", padding: spacing.xs, gap: spacing.xs, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  tab: { flex: 1, minHeight: 48, padding: spacing.sm, justifyContent: "center", borderRadius: radius.sm },
  selected: { borderColor: colors.mint, backgroundColor: colors.mint },
  selectedLabel: { color: colors.background },
  dim: { opacity: 0.65 },
  danger: { color: colors.danger },
});
