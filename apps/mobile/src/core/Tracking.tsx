import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { tripProgress } from "@tripsee/shared";
import type { Trip } from "../state/types";
import { colors, radius, spacing, typography } from "../theme/tokens";

type Progress = ReturnType<typeof tripProgress>;

function Meter({ label, value }: { label: string; value: Progress["destinations"] }) {
  const { visited, total, percent } = value;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent, text: total ? `${visited} of ${total} visited, ${percent}%` : "None scheduled" }}
      style={styles.meter}
    >
      <View style={styles.line}>
        <Text style={styles.heading}>{label}</Text>
        <Text style={styles.count}>{total ? `${visited}/${total} visited · ${percent}%` : "None scheduled"}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
    </View>
  );
}

export function ProgressSummary({ trip }: { trip: Trip }) {
  const { activities, destinations } = tripProgress(trip);
  return (
    <View testID="tracking-summary" style={styles.card}>
      {activities.total > 0 && <Meter label="Scheduled activities" value={activities} />}
      <Meter label="Destinations" value={destinations} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderColor: colors.border, borderWidth: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  meter: { gap: spacing.sm },
  line: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.xs },
  heading: { flexGrow: 1, fontSize: typography.body, fontWeight: "700", color: colors.textPrimary },
  count: { color: colors.mint, fontSize: typography.caption, fontWeight: "700", fontVariant: ["tabular-nums"] },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.borderStrong, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.mint },
});
