import { MotionModal as Modal, useMotion } from "../theme/Motion";
import { coordinates, searchLocalPlaces, searchQuery, type PlaceResults } from "@tripsee/shared";
import { isCoordinateQuery, pinText } from "./pin";
import { searchPlaces, type GeoResult } from "../api/places";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import MapView, { Marker, PROVIDER_DEFAULT, Region } from "./MapSurface";
import { colors, radius, spacing, typography } from "../theme/tokens";

export type PickedLocation = { label: string; short?: string; lat: number; lng: number };

const FALLBACK_REGION: Region = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 12,
  longitudeDelta: 12,
};

type PickerProps = {
  nearby?: readonly GeoResult[];
  initial?: PickedLocation | null;
  initialQuery?: string;
  selectResultOnTap?: boolean;
  previewOnly?: boolean;
  onClose: () => void;
  onSelect: (loc: PickedLocation) => void;
};

export function LocationPickerModal(props: PickerProps & { visible: boolean }) {
  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={() => {
      Keyboard.dismiss();
      props.onClose();
    }}>
      {props.visible && <LocationPicker {...props} />}
    </Modal>
  );
}

// A fresh instance per opening keeps draft edits independent of parent renders.
export function LocationPicker({ initial, initialQuery = "", nearby, selectResultOnTap, previewOnly, onClose, onSelect }: PickerProps) {
  const motion = useMotion();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView | null>(null);
  const [query, setQuery] = useState(initial ? "" : initialQuery.slice(0, 120));
  const [source, setSource] = useState<PlaceResults["source"]>();
  const [results, setResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<PickedLocation | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(false);

  const requestId = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function invalidateSearch() {
    requestId.current++;
    clearTimeout(pending.current);
  }
  useEffect(() => () => {
    requestId.current++;
    clearTimeout(pending.current);
  }, []);

  function close() {
    invalidateSearch();
    Keyboard.dismiss();
    onClose();
  }

  async function search(value: string, submit = false) {
    invalidateSearch();
    const id = requestId.current;
    if (submit) Keyboard.dismiss();
    const parsed = searchQuery.safeParse({ q: value });
    if (!parsed.success) {
      if (submit) setError("Enter at least two characters or a latitude, longitude pair.");
      return;
    }
    const local = searchLocalPlaces(parsed.data.q, nearby);
    setSearching(true);
    setRetry(false);
    setError(null);
    try {
      const response = await searchPlaces(parsed.data.q);
      if (requestId.current !== id) return;
      const matches = new Map<string, GeoResult>();
      for (const place of [...local, ...response.places]) {
        const key = `${place.lat.toFixed(5)},${place.lng.toFixed(5)}`;
        if (!matches.has(key)) matches.set(key, place);
      }
      setSource(response.source);
      setResults([...matches.values()].slice(0, 8));
      if (matches.size === 0) {
        const fallback = response.source === "fallback";
        setRetry(fallback);
        setError(isCoordinateQuery(value)
          ? "Use latitude from −90 to 90, then longitude from −180 to 180."
          : fallback ? "Search unavailable. Try a map pin." : "No matches. Try another place or drop a pin.");
      }
    } catch {
      if (requestId.current !== id) return;
      setResults(local);
      setSource("fallback");
      setRetry(true);
      if (!local.length) setError("Search unavailable. Retry or tap the map to drop a pin.");
    } finally {
      if (requestId.current === id) setSearching(false);
    }
  }

  function changeQuery(value: string) {
    invalidateSearch();
    setQuery(value);
    setResults(searchLocalPlaces(value, nearby));
    setSource("local");
    setPicked(null);
    setSearching(false);
    setError(null);
    setRetry(false);
    if (value.trim().length >= 3) pending.current = setTimeout(() => void search(value), 360);
  }

  useEffect(() => {
    if (!initial && initialQuery.trim().length >= 2) changeQuery(initialQuery.slice(0, 120));
    // Only initialize on open. Typing and selecting pins are handled by the controls.
  }, []);

  function chooseResult(result: GeoResult) {
    const { lat, lng, label, short } = result;
    const place = { label, lat, lng, short: isCoordinateQuery(query) ? undefined : short };
    if (selectResultOnTap) {
      invalidateSearch();
      Keyboard.dismiss();
      onSelect(place);
      return;
    }
    Keyboard.dismiss();
    changeQuery("");
    setPicked(place);
    mapRef.current?.animateToRegion({ latitude: lat, longitude: lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }, motion ? 300 : 0);
  }

  function dropPin(lat: number, lng: number) {
    if (!coordinates.safeParse({ lat, lng }).success) return;
    Keyboard.dismiss();
    changeQuery("");
    setPicked({ label: pinText(lat, lng), short: picked?.short, lat, lng });
  }

  // Center on the trip without treating its first pin as a selection.
  const center = initial ?? nearby?.[0];
  const delta = initial ? 0.05 : 0.5;
  const initialRegion: Region = center
    ? { latitude: center.lat, longitude: center.lng, latitudeDelta: delta, longitudeDelta: delta }
    : FALLBACK_REGION;

  return (
    <KeyboardAvoidingView accessibilityViewIsModal style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.headerSafe, { paddingTop: insets.top }]}>
        <View style={styles.headerRow}>
          <Pressable testID="place-close" accessibilityRole="button" accessibilityLabel="Close location picker" style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]} onPress={close}>
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Choose location</Text>
          <View style={styles.iconBtn} />
        </View>
        <View style={styles.searchRow}>
          <TextInput
            testID="place-query"
            accessibilityLabel="Place name or latitude, longitude"
            maxLength={120}
            style={styles.searchInput}
            value={query}
            onChangeText={changeQuery}
            placeholder="Place or coordinates"
            placeholderTextColor={colors.textSecondary}
            returnKeyType="search"
            autoCorrect={false}
            onSubmitEditing={() => void search(query, true)}
          />
          {searching ? <ActivityIndicator size="small" color={colors.textTertiary} /> : null}
          {query.length > 0 && !searching ? (
            <Pressable testID="place-clear" accessibilityRole="button" accessibilityLabel="Clear search" style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]} onPress={() => changeQuery("")}>
              <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
            </Pressable>
          ) : null}
          <Pressable testID="place-search" accessibilityRole="button" accessibilityState={{ busy: searching, disabled: searching }} style={({ pressed }) => [styles.action, pressed && styles.pressed]} disabled={searching} onPress={() => void search(query, true)}>
            <Text style={styles.actionText}>Search</Text>
          </Pressable>
        </View>
        {!query.trim() && <Text style={styles.guide}>Tap the map to drop a pin. Drag to adjust.</Text>}
      </View>

        {results.length > 0 ? (
          <View style={styles.results}>
            <View style={styles.resultHeading}>
              <Text style={styles.resultTitle} accessibilityLiveRegion="polite">
                {source === "photon" ? "© OpenStreetMap contributors" : source === "fallback" ? "Local matches" : "Place suggestions"}
              </Text>
              {source === "fallback" && <Pressable testID="place-retry" accessibilityRole="button" style={({ pressed }) => [styles.action, pressed && styles.pressed]} onPress={() => void search(query, true)}>
                <Text style={styles.actionText}>Retry</Text>
              </Pressable>}
            </View>
            <FlatList
              data={results}
              keyExtractor={(item, i) => `${item.lat},${item.lng},${i}`}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item, index }) => (
                <Pressable testID={`place-result-${index + 1}`} accessibilityRole="button"
                  accessibilityHint={previewOnly ? "Shows this place on the map." : selectResultOnTap ? "Opens the day selector for this place." : undefined}
                  style={({ pressed }) => [styles.resultRow, pressed && styles.pressed]} onPress={() => chooseResult(item)}>
                  <Ionicons name="location-outline" size={18} color={colors.actionText} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.resultTitle} numberOfLines={1}>
                      {item.short}
                    </Text>
                    {item.label !== item.short && <Text style={styles.resultSub} numberOfLines={2}>{item.label}</Text>}
                  </View>
                  {selectResultOnTap && <Ionicons name={previewOnly ? "chevron-forward" : "add-circle-outline"} size={22} color={colors.actionText} />}
                </Pressable>
              )}
            />
          </View>
        ) : null}

        {error && results.length === 0 ? (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={16} color={colors.textSecondary} />
            <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
            {retry && <Pressable testID="place-retry" accessibilityRole="button" style={({ pressed }) => [styles.action, pressed && styles.pressed]} onPress={() => void search(query, true)}>
              <Text style={styles.actionText}>Retry</Text>
            </Pressable>}
          </View>
        ) : null}

      <View style={styles.mapWrap}>
        <MapView testID="place-map"
          ref={(r) => {
            mapRef.current = r;
          }}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_DEFAULT}
          initialRegion={initialRegion}
          onPress={(e) => dropPin(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude)}
        >
          {picked ? (
            <Marker testID="place-marker"
              coordinate={{ latitude: picked.lat, longitude: picked.lng }}
              draggable
              onDragEnd={(e) => dropPin(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude)}
              title={picked.label}
            />
          ) : null}
        </MapView>
      </View>
      {picked && <SafeAreaView edges={["bottom"]} style={styles.footer}>
        {picked ? (
          <View style={styles.pickedRow}>
            <Ionicons name="pin" size={18} color={colors.actionText} />
            <Text accessibilityLiveRegion="polite" style={styles.pickedText} numberOfLines={2}>
              {picked.label}
            </Text>
          </View>
        ) : null}
        <Pressable
          testID="place-confirm"
          accessibilityRole="button"
          accessibilityState={{ disabled: !picked }}
          style={({ pressed }) => [styles.confirmBtn, !picked && styles.confirmBtnDisabled, pressed && styles.pressed]}
          disabled={!picked}
          onPress={() => {
            if (picked) {
              invalidateSearch();
              Keyboard.dismiss();
              onSelect(picked);
            }
          }}
        >
          <Text style={styles.confirmText}>{previewOnly ? "Show on map" : selectResultOnTap ? "Choose a day for this pin" : "Use this location"}</Text>
        </Pressable>
      </SafeAreaView>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  headerSafe: { backgroundColor: colors.backgroundAlt, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  headerTitle: { flexShrink: 1, textAlign: "center", color: colors.textPrimary, fontSize: typography.body, fontWeight: "800" },
  pressed: { opacity: 0.62 },
  iconBtn: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, minWidth: 0, color: colors.textPrimary, fontSize: typography.body, padding: 0, minHeight: 48 },
  mapWrap: { flex: 1, minHeight: 0 },
  results: {
    marginTop: spacing.xs,
    marginHorizontal: spacing.md,
    maxHeight: "42%",
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    zIndex: 50,
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  errorBanner: {
    marginTop: spacing.xs,
    marginHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    zIndex: 50,
    elevation: 8,
  },
  errorText: { flex: 1, color: colors.textSecondary, fontSize: typography.caption },
  resultRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  resultTitle: { flexShrink: 1, color: colors.textPrimary, fontSize: typography.body, fontWeight: "700" },
  resultSub: { color: colors.textSecondary, fontSize: typography.caption, marginTop: 2 },
  guide: { color: colors.textSecondary, fontSize: typography.caption, marginHorizontal: spacing.md, marginBottom: spacing.md },
  resultHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, paddingHorizontal: spacing.md },
  action: { minWidth: 48, minHeight: 48, justifyContent: "center" },
  actionText: { color: colors.accent, fontSize: typography.body, fontWeight: "700" },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.backgroundAlt,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  pickedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  pickedText: { flex: 1, color: colors.textPrimary, fontSize: typography.body },
  confirmBtn: {
    borderRadius: radius.md,
    alignItems: "center",
    paddingVertical: spacing.md,
    minHeight: 48,
    backgroundColor: colors.primary,
  },
  confirmBtnDisabled: { opacity: 0.4 },
  confirmText: { color: colors.textPrimary, fontSize: typography.body, fontWeight: "800" },
});
