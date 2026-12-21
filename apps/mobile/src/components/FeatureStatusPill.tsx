import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, typography } from "../theme/tokens";

type Props = {
  status: "ready" | "in_progress" | "planned";
};

const map = {
  ready: { label: "Ready", bg: "#E8F5E9", fg: colors.success },
  in_progress: { label: "In progress", bg: "#E8F0FE", fg: colors.primary },
  planned: { label: "Planned", bg: "#FFF4E5", fg: colors.warning },
};

export function FeatureStatusPill({ status }: Props) {
  const value = map[status];

  return (
    <View style={[styles.pill, { backgroundColor: value.bg }]}>
      <Text style={[styles.text, { color: value.fg }]}>{value.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  text: {
    fontSize: typography.caption,
    fontWeight: "600",
  },
});
