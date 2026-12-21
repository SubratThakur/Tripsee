import React, { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { activityProgress, destinationsFor, tripProgress } from "@tripsee/shared";
import type { Trip, TripActivity } from "../state/types";
import { colors, radius, spacing, typography } from "../theme/tokens";

export type TrackingFilter = "all" | "planned" | "completed" | "skipped";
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

function Stops({ trip, canEdit, onToggle }: Pick<TrackingProps, "trip" | "canEdit" | "onToggle">) {
  const visited = new Set(trip.visitedDestinationIds);
  const byStop = new Map<string, TripActivity[]>();
  for (const activity of trip.activities) {
    if (!activity.destinationId || activity.day < 1) continue;
    const list = byStop.get(activity.destinationId) ?? [];
    list.push(activity);
    byStop.set(activity.destinationId, list);
  }

  return (
    <View>
      <Text style={styles.secondary}>
        {canEdit ? "Mark visits separately from activities." : "Destination visits are tracked separately from activities."}
      </Text>
      {destinationsFor(trip).map((stop, i) => {
        const checked = visited.has(stop.id);
        const progress = activityProgress(byStop.get(stop.id) ?? []);
        const detail = progress.total
          ? `${progress.visited} of ${progress.total} activities visited`
          : "No scheduled activities";
        const status = checked ? "Visited" : "Pending";
        return (
          <Pressable
            key={stop.id}
            testID={`tracking-stop-${i + 1}`}
            accessibilityRole={canEdit ? "checkbox" : "text"}
            accessibilityState={canEdit ? { checked } : undefined}
            accessibilityLabel={`Stop ${i + 1}, ${stop.name}, ${status}, ${detail}`}
            disabled={!canEdit}
            onPress={() => onToggle(stop.id)}
            style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
          >
            <View style={styles.stopName}>
              <Text style={styles.heading}>{i + 1}. {stop.name}</Text>
              <Text style={styles.secondary}>{detail}</Text>
            </View>
            <Text style={checked ? styles.count : styles.secondary}>{status}</Text>
            {canEdit && (
              <Ionicons name={checked ? "checkbox" : "square-outline"} color={checked ? colors.mint : colors.textSecondary} size={22} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

type TrackingProps = {
  trip: Trip;
  canEdit: boolean;
  onToggle: (destinationId: string) => void;
  filter: TrackingFilter;
  onFilter: (filter: TrackingFilter) => void;
};

export function Tracking({ trip, canEdit, onToggle, filter, onFilter }: TrackingProps) {
  const [expanded, setExpanded] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 365;
  const { activities, destinations } = tripProgress(trip);
  const hasActivities = activities.total > 0 || filter !== "all";
  const filters: [TrackingFilter, string, number][] = [
    ["all", "All", activities.total],
    ["planned", "Pending", activities.pending],
    ["completed", "Visited", activities.visited],
    ["skipped", "Skipped", activities.skipped],
  ];

  return (
    <View style={styles.card}>
      {hasActivities && <>
        <Meter label="Scheduled activities" value={activities} />
        <View style={styles.filters}>
          {filters.map(([key, label, count]) => {
            const selected = filter === key;
            return (
              <Pressable
                key={key}
                testID={`tracking-filter-${key}`}
                accessibilityRole="button"
                accessibilityLabel={`${label} activities, ${count}`}
                accessibilityState={{ selected }}
                onPress={() => onFilter(key)}
                style={({ pressed }) => [styles.filter, compact && styles.wideFilter, selected && styles.selected, pressed && styles.pressed]}
              >
                <Text style={[styles.secondary, styles.filterText, selected && styles.active]}>{label}</Text>
                <Text style={[styles.number, selected && styles.active]}>{count}</Text>
              </Pressable>
            );
          })}
        </View>
      </>}
      <Pressable
        testID="tracking-destinations"
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Destinations, ${destinations.visited} of ${destinations.total} visited`}
        style={({ pressed }) => [styles.line, styles.disclosure, hasActivities && styles.divider, pressed && styles.pressed]}
        onPress={() => setExpanded(value => !value)}
      >
        <Text style={styles.heading}>Destinations</Text>
        <Text style={styles.count}>{destinations.visited}/{destinations.total} visited</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} color={colors.textSecondary} size={18} />
      </Pressable>
      {expanded && <Stops trip={trip} canEdit={canEdit} onToggle={onToggle} />}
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
  secondary: { fontSize: typography.caption, color: colors.textSecondary },
  filterText: { textAlign: "center", fontSize: typography.caption },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  filter: {
    minHeight: 48, minWidth: 60, flexGrow: 1, flexBasis: "22%", alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surfaceMuted, padding: spacing.xs, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm,
  },
  wideFilter: { flexBasis: "45%", flexDirection: "row", gap: spacing.sm },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  active: { color: colors.background, fontWeight: "800" },
  number: { fontSize: typography.h3, color: colors.textPrimary, fontWeight: "700" },
  disclosure: { minHeight: 48 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  pressed: { opacity: 0.65 },
  stop: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md,
    minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong,
  },
  stopName: { flex: 1, gap: spacing.xs },
});
