import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, typography } from "../../theme/tokens";

type Props = {
  title: string;
  subtitle: string;
};

export function AppTopHeader({ title, subtitle }: Props) {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { marginBottom: spacing.xs },
  title: { fontSize: typography.h1, fontWeight: "700", color: colors.textPrimary },
  subtitle: {
    fontSize: typography.body,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    lineHeight: 21,
  },
});
