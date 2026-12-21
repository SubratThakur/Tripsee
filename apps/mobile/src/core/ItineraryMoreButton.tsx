import React from "react";
import { Pressable, StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, radius } from "../theme/tokens";

export function MoreButton({ id, label, expanded, onPress }: {
  id: string; label: string; expanded: boolean; onPress: () => void;
}) {
  return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ expanded }} onPress={onPress}
    style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
    <Ionicons name="ellipsis-horizontal" color={expanded ? colors.mint : colors.textSecondary} size={23} />
  </Pressable>;
}

const styles = StyleSheet.create({
  button: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: radius.sm },
  pressed: { opacity: 0.65 },
});
