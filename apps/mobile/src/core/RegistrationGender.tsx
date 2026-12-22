import Ionicons from "@expo/vector-icons/Ionicons";
import { genderSchema, type Gender } from "@tripsee/shared";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, typography } from "../theme/tokens";

export function RegistrationGender({ value, choose, disabled }: {
  value?: Gender; choose: (gender: Gender) => void; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <View style={styles.field}>
    <Text style={styles.label}>Gender (optional)</Text>
    <Pressable testID="auth-gender" accessibilityRole="button" accessibilityLabel="Gender (optional)"
      accessibilityValue={{ text: value ?? "Choose gender" }} accessibilityState={{ expanded: open, disabled }}
      disabled={disabled} style={styles.trigger} onPress={() => setOpen(value => !value)}>
      <Text style={[styles.value, !value && styles.placeholder]}>{value ?? "Choose gender"}</Text>
      <Ionicons name={open ? "chevron-up-outline" : "chevron-down-outline"} size={19} color={colors.textSecondary} />
    </Pressable>
    {open && !disabled && <View accessibilityRole="radiogroup" accessibilityLabel="Gender choices" style={styles.options}>
      {genderSchema.options.map(gender => <Pressable key={gender} accessibilityRole="radio"
        accessibilityState={{ checked: value === gender }} style={styles.option}
        onPress={() => { choose(gender); setOpen(false); }}>
        <Text style={styles.value}>{gender}</Text>
        {value === gender && <Ionicons name="checkmark" size={20} color={colors.mint} />}
      </Pressable>)}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "700" },
  trigger: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  value: { color: colors.textPrimary, fontSize: typography.body, flexShrink: 1 },
  placeholder: { color: colors.textTertiary },
  options: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md },
  option: { minHeight: 44, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
