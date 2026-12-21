import { MotionModal as Modal } from "../theme/Motion";
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import DateTimePicker, { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, radius, spacing, typography } from "../theme/tokens";
import { formatLongDate, parseISODate, toISODate } from "./dateUtils";

export function DateField({
  label,
  value,
  onChange,
  placeholder = "Select date",
  minimumDate,
  clearable = true,
}: {
  label: string;
  value?: string;
  onChange: (iso: string | undefined) => void;
  placeholder?: string;
  minimumDate?: Date;
  clearable?: boolean;
}) {
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [temp, setTemp] = useState<Date>(() => (value ? parseISODate(value) ?? new Date() : new Date()));

  function openPicker() {
    setTemp(value ? parseISODate(value) ?? new Date() : new Date());
    setOpen(true);
  }

  function onAndroidChange(event: DateTimePickerEvent, date?: Date) {
    setOpen(false);
    if (event.type === "set" && date) onChange(toISODate(date));
  }

  const display = formatLongDate(value);

  return (
    <View style={{ gap: 6, alignSelf: "stretch" }}>
      <Text accessible={false} style={styles.label}>{label}</Text>
      <View style={styles.field}>
        <Pressable testID="date-field" accessibilityRole="button" accessibilityLabel={label}
          accessibilityValue={{ text: display ?? placeholder }} accessibilityState={{ expanded: open }}
          style={({ pressed }) => [styles.open, pressed && styles.pressed]} onPress={openPicker}>
          <Ionicons name="calendar-outline" size={19} color={value ? colors.accent : colors.textSecondary} />
          <Text style={[styles.value, !value && styles.placeholder]}>{display ?? placeholder}</Text>
          <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
        </Pressable>
        {value && clearable && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label}`}
            style={({ pressed }) => [styles.control, pressed && styles.pressed]} onPress={() => onChange(undefined)}>
            <Ionicons name="close-circle" size={21} color={colors.textSecondary} />
          </Pressable>
        )}
      </View>

      {open && Platform.OS === "android" ? (
        <DateTimePicker value={temp} mode="date" display="default" minimumDate={minimumDate} onChange={onAndroidChange} />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable accessible={false} style={styles.overlay} onPress={() => setOpen(false)}>
            <Pressable accessible={false} accessibilityViewIsModal style={styles.sheet} onPress={() => {}}>
              <View style={styles.sheetHead}>
                <Pressable accessibilityRole="button" style={({ pressed }) => [styles.control, pressed && styles.pressed]} onPress={() => setOpen(false)}>
                  <Text style={styles.cancel}>Cancel</Text>
                </Pressable>
                <Text style={styles.sheetTitle}>{label}</Text>
                <Pressable
                  onPress={() => {
                    onChange(toISODate(temp));
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.control, pressed && styles.pressed]}
                >
                  <Text style={styles.done}>Done</Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={temp}
                mode="date"
                display={height < 510 ? "spinner" : "inline"}
                themeVariant="dark"
                accentColor={colors.mint}
                minimumDate={minimumDate}
                onChange={(_, date) => date && setTemp(date)}
                style={styles.iosPicker}
              />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "700" },
  pressed: { opacity: 0.65 },
  control: { minHeight: 48, minWidth: 48, alignItems: "center", justifyContent: "center" },
  open: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md },
  field: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
  },
  value: { flex: 1, color: colors.textPrimary, fontSize: typography.body, fontWeight: "600" },
  placeholder: { color: colors.textSecondary, fontWeight: "400" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.backgroundAlt,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingBottom: spacing.xl,
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetTitle: { flexShrink: 1, textAlign: "center", color: colors.textPrimary, fontSize: typography.body, fontWeight: "800" },
  cancel: { color: colors.textSecondary, fontSize: typography.body, fontWeight: "600" },
  done: { color: colors.actionText, fontSize: typography.body, fontWeight: "800" },
  iosPicker: { alignSelf: "center", width: "94%", maxWidth: 450 },
});
