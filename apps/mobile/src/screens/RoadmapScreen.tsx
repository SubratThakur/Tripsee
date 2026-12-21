import React from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { PhaseCard } from "../components/PhaseCard";
import { TopBar } from "../components/TopBar";
import { phaseBlocks } from "../data/phaseFeatures";
import { colors, spacing, typography } from "../theme/tokens";

export function RoadmapScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <TopBar />

        <View style={styles.hero}>
          <Text style={styles.heroTitle}>Phase-based product build screens</Text>
          <Text style={styles.heroSubtitle}>
            Each section represents an initial screen set for your roadmap.
            Visual language is kept clean, minimal, and scalable for real app
            implementation.
          </Text>
        </View>

        {phaseBlocks.map((block) => (
          <PhaseCard key={block.phase} block={block} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  hero: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  heroTitle: {
    color: colors.textPrimary,
    fontSize: typography.h2,
    fontWeight: "700",
  },
  heroSubtitle: {
    color: colors.textSecondary,
    fontSize: typography.body,
    lineHeight: 22,
    marginTop: spacing.sm,
  },
});
