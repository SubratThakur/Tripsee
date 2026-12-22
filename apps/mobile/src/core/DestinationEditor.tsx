import { Alert } from "../components/Alert";
import { renameDestination, setDestinationPin } from "./destinationFields";
import { LocationPickerModal } from "./LocationPicker";
import React, { useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Trip } from "../state/types";
import { colors, radius, spacing, typography } from "../theme/tokens";

type Stops = NonNullable<Trip["destinations"]>;

export function DestinationEditor({ stops, onChange, trip, onEditPin }: {
  stops: Stops;
  onChange: (stops: Stops) => void;
  trip?: Trip;
  onEditPin?: (id: string) => void;
}) {
  const [editingId, setEditingId] = useState<string>();
  const editing = stops.find(stop => stop.id === editingId);

  function replace(next: Stops[number]) {
    onChange(stops.map(stop => stop.id === next.id ? next : stop));
  }

  function move(from: number, to: number) {
    const next = stops.slice();
    [next[to], next[from]] = [next[from], next[to]];
    onChange(next);
  }

  function remove(id: string) {
    const removeStop = () => onChange(stops.filter(stop => stop.id !== id));
    if (trip?.activities.some(activity => activity.destinationId === id)) {
      return Alert.alert("Remove this destination?", "Linked activities will stay on the itinerary with their locations.",
        [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: removeStop }]);
    }
    removeStop();
  }

  return (
    <View style={styles.group}>
      <Text style={styles.label}>Destinations in travel order</Text>
      {stops.map((stop, index) => {
        const position = index + 1;
        const label = `Destination ${position}`;
        const pinned = stop.lat != null && stop.lng != null;
        return (
          <View key={stop.id} style={styles.card}>
            <View style={styles.row}>
              <View style={styles.numberBadge}><Text style={styles.number}>{position}</Text></View>
              <TextInput
                testID={index === 0 ? "trip-destination" : `trip-destination-${position}`}
                accessibilityLabel={label}
                accessibilityHint={pinned ? "Renaming removes this map pin." : undefined}
                value={stop.name}
                maxLength={200}
                style={styles.input}
                placeholder="City or place"
                placeholderTextColor={colors.textSecondary}
                onChangeText={name => replace(renameDestination(stop, name))}
              />
              {stops.length > 1 && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label}`}
                  testID={`trip-destination-remove-${position}`} style={({ pressed }) => [styles.icon, pressed && styles.pressed]} onPress={() => remove(stop.id)}>
                  <Ionicons name="close" color={colors.danger} size={20} />
                </Pressable>
              )}
            </View>
            {pinned && <Text style={styles.coordinates}>{stop.lat?.toFixed(5)}, {stop.lng?.toFixed(5)}</Text>}
            <View style={[styles.row, styles.controls]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${pinned ? "Edit" : "Add"} pin for ${label}`}
                accessibilityValue={pinned ? { text: stop.location ?? `${stop.lat}, ${stop.lng}` } : undefined}
                testID={`trip-destination-pin-${position}`} style={({ pressed }) => [styles.pin, pressed && styles.pressed]} onPress={() => {
                  Keyboard.dismiss();
                  if (onEditPin) onEditPin(stop.id);
                  else setEditingId(stop.id);
                }}>
                <Ionicons name="location-outline" color={colors.accent} size={18} />
                <Text style={styles.pinText}>
                  {pinned ? "Edit pin" : "Search or drop a pin"}
                </Text>
              </Pressable>
              {pinned && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Clear pin for ${label}`}
                  testID={`trip-destination-clear-${position}`} style={({ pressed }) => [styles.icon, pressed && styles.pressed]} onPress={() => replace(setDestinationPin(stop, null))}>
                  <Text style={styles.clear}>Clear</Text>
                </Pressable>
              )}
              {index > 0 && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Move ${label} earlier`}
                  testID={`trip-destination-up-${position}`} style={({ pressed }) => [styles.icon, pressed && styles.pressed]} onPress={() => move(index, index - 1)}>
                  <Ionicons name="arrow-up" color={colors.textPrimary} size={19} />
                </Pressable>
              )}
              {position < stops.length && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Move ${label} later`}
                  testID={`trip-destination-down-${position}`} style={({ pressed }) => [styles.icon, pressed && styles.pressed]} onPress={() => move(index, index + 1)}>
                  <Ionicons name="arrow-down" color={colors.textPrimary} size={19} />
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
      {editing && (
        <LocationPickerModal
          visible
          initialQuery={editing.name}
          initial={editing.lat != null && editing.lng != null
            ? { lat: editing.lat, lng: editing.lng, label: editing.location || editing.name } : null}
          onClose={() => setEditingId(undefined)}
          onSelect={pin => {
            replace(setDestinationPin(editing, pin));
            setEditingId(undefined);
          }}
        />
      )}
      {stops.length < 30 && (
        <Pressable accessibilityRole="button" testID="trip-destination-add" style={({ pressed }) => [styles.add, pressed && styles.pressed]}
          onPress={() => onChange([...stops, { id: `stop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: "" }])}>
          <Ionicons name="add" size={18} color={colors.accent} />
          <Text style={styles.addText}>Add destination</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  label: { color: colors.textSecondary, fontWeight: "600", fontSize: typography.caption },
  card: { backgroundColor: colors.surfaceMuted, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong },
  controls: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  coordinates: { color: colors.textSecondary, fontSize: typography.caption, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  pressed: { opacity: 0.6 },
  row: { flexDirection: "row", alignItems: "center" },
  pin: { flex: 1, flexDirection: "row", alignItems: "center", minHeight: 48, gap: spacing.xs, paddingHorizontal: spacing.sm },
  pinText: { flex: 1, color: colors.accent, fontSize: typography.caption },
  clear: { color: colors.textSecondary, paddingHorizontal: spacing.xs },
  numberBadge: { minWidth: 28, minHeight: 28, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center", marginHorizontal: spacing.sm },
  number: { color: colors.accent, fontSize: typography.caption, fontWeight: "800" },
  input: { flex: 1, color: colors.textPrimary, fontSize: typography.body, minHeight: 48 },
  icon: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  add: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: 48 },
  addText: { color: colors.accent, fontWeight: "600", fontSize: typography.body },
});
