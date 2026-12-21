import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, typography } from "../theme/tokens";

export function TopBar() {
  return (
    <View style={styles.wrapper}>
      <View>
        <Text style={styles.title}>TripSee</Text>
        <Text style={styles.subtitle}>Product roadmap preview app</Text>
      </View>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>Client-first</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: "center",
    justifyContent: "space-between",
    flexDirection: "row",
    marginBottom: spacing.lg,
  },
  title: {
    color: colors.textPrimary,
    fontSize: typography.h2,
    fontWeight: "700",
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: typography.caption,
    marginTop: spacing.xs,
  },
  badge: {
    backgroundColor: colors.primarySoft,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  badgeText: {
    color: colors.primary,
    fontSize: typography.caption,
    fontWeight: "600",
  },
});
