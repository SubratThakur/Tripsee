import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography } from "../theme/tokens";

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
