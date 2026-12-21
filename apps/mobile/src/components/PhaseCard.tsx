import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { PhaseBlock } from "../data/phaseFeatures";
import { phaseStyles } from "../theme/phaseStyles";
import { colors, radius, spacing, typography } from "../theme/tokens";
import { FeatureStatusPill } from "./FeatureStatusPill";

type Props = {
  block: PhaseBlock;
};

export function PhaseCard({ block }: Props) {
  const tone = phaseStyles[block.phase];

  return (
    <View style={styles.card}>
      <View style={[styles.leftAccent, { backgroundColor: tone.leftAccent }]} />
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <View style={[styles.phaseBadge, { backgroundColor: tone.badgeBg }]}>
            <Text style={[styles.phaseBadgeText, { color: tone.badgeText }]}>
              Phase {block.phase}
            </Text>
          </View>
          <Text style={styles.phaseTitle}>{block.title}</Text>
        </View>

        <Text style={styles.objective}>{block.objective}</Text>

        <View style={styles.featureList}>
          {block.features.map((feature) => (
            <View key={`${block.phase}-${feature.label}`} style={styles.featureRow}>
              <View style={styles.featureTextWrap}>
                <View style={styles.featureBullet} />
                <Text style={styles.featureText}>{feature.label}</Text>
              </View>
              <FeatureStatusPill status={feature.status} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: spacing.lg,
    flexDirection: "row",
  },
  leftAccent: {
    width: 6,
  },
  content: {
    flex: 1,
    padding: spacing.lg,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  phaseBadge: {
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  phaseBadgeText: {
    fontSize: typography.caption,
    fontWeight: "700",
  },
  phaseTitle: {
    color: colors.textPrimary,
    fontSize: typography.h3,
    fontWeight: "700",
  },
  objective: {
    color: colors.textSecondary,
    fontSize: typography.body,
    marginTop: spacing.md,
    lineHeight: 20,
  },
  featureList: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  featureRow: {
    alignItems: "center",
    justifyContent: "space-between",
    flexDirection: "row",
    gap: spacing.sm,
  },
  featureTextWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  featureBullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.textTertiary,
  },
  featureText: {
    color: colors.textPrimary,
    fontSize: typography.body,
    lineHeight: 20,
    flexShrink: 1,
  },
});
