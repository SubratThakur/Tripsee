import Ionicons from "@expo/vector-icons/Ionicons";
import { useMotion } from "../theme/Motion";
import { statusLabel } from "../state/itinerary";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import MapView, { Marker, Polyline, type Region } from "react-native-maps";
import { coordinates, estimateRoute, itineraryLength, type Coordinates, type RouteResult } from "@tripsee/shared";
import { API_CONFIG } from "../api/config";
import { requestRoute } from "../api/places";
import { routeStops, tripPlaceSuggestions, formatDistance, type Stop, type Scope } from "../state/route";
import type { Trip, TripActivity } from "../state/types";
import { colors, spacing, radius } from "../theme/tokens";
import { LocationPickerModal, type PickedLocation } from "./LocationPicker";
import { pinText } from "./pin";
import { MoreButton } from "./ItineraryMoreButton";

class MapErrorBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <Text style={styles.hint}>Map unavailable. Use the stop list below.</Text> : this.props.children;
  }
}

function nativePoint(point: Coordinates) {
  return { latitude: point.lat, longitude: point.lng };
}

type CanvasProps = {
  stops: Stop[];
  height: number;
  route?: RouteResult;
  target?: Stop;
  draft?: PickedLocation;
  drop?: (location: PickedLocation) => void;
};

function mapRegion(points: Coordinates[], aspect: number): Region {
  if (!points.length) return { latitude: 20, longitude: 78, latitudeDelta: 70, longitudeDelta: 70 };
  const latitudes = points.map(point => point.lat);
  const longitudes = points.map(point => point.lng);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  let west = Math.min(...longitudes);
  let east = Math.max(...longitudes);
  if (east - west > 180) {
    const wrapped = longitudes.map(lng => lng < 0 ? lng + 360 : lng);
    const min = Math.min(...wrapped);
    const max = Math.max(...wrapped);
    if (max - min < east - west) [west, east] = [min, max];
  }
  const latitude = (south + north) / 2;
  const longitude = (((west + east) / 2 + 180) % 360) - 180;
  const latitudeScale = Math.max(0.15, Math.cos(latitude * Math.PI / 180));
  const longitudeSpan = Math.max(0.05, (east - west) * 1.25);
  const latitudeDelta = Math.min(170, Math.max(0.05, (north - south) * 1.28, longitudeSpan * latitudeScale / aspect));
  const longitudeDelta = Math.min(360, Math.max(longitudeSpan, latitudeDelta * aspect / latitudeScale));
  return { latitude, longitude, latitudeDelta, longitudeDelta };
}

function Canvas({ stops, height, route, target, draft, drop }: CanvasProps) {
  const motion = useMotion();
  const ref = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [width, setWidth] = useState(0);
  const line = route?.geometry ?? stops;
  const region = mapRegion(draft ? [draft] : target ? [target] : line,
    width && height ? width / height : 2);
  const { latitude, longitude, latitudeDelta, longitudeDelta } = region;
  useEffect(() => {
    if (!ready || !width) return;
    ref.current?.animateToRegion({ latitude, longitude, latitudeDelta, longitudeDelta }, motion ? 460 : 0);
  }, [ready, width, latitude, longitude, latitudeDelta, longitudeDelta, motion]);

  return <View style={{ height }} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <MapErrorBoundary>
      <MapView ref={ref} testID="route-map" style={StyleSheet.absoluteFill}
        onMapReady={() => setReady(true)}
        initialRegion={region}
        onLongPress={drop ? event => {
          const { latitude: lat, longitude: lng } = event.nativeEvent.coordinate;
          if (coordinates.safeParse({ lat, lng }).success) drop({ lat, lng, label: pinText(lat, lng) });
        } : undefined}>
        {line.length > 1 && <Polyline coordinates={line.map(nativePoint)} strokeWidth={4}
          lineDashPattern={route?.source === "osrm" ? undefined : [8, 6]} strokeColor={colors.primaryDeep} />}
        {draft && <Marker coordinate={nativePoint(draft)} title={draft.label} pinColor={colors.mint} />}
        {stops.map((stop, i) => <Marker key={stop.id} coordinate={nativePoint(stop)}
          title={`${i + 1}. ${stop.title} · ${statusLabel[stop.status]}`} description={stop.location}
          pinColor={stop.status === "completed" ? colors.mint : stop.status === "skipped" ? colors.textTertiary : colors.primary} />)}
      </MapView>
    </MapErrorBoundary>
  </View>;
}

function Button({ label, onPress, selected, id, disabled }: {
  label: string; onPress: () => void; selected?: boolean; id?: string; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }}
    testID={id} disabled={disabled} style={({ pressed }) => [styles.button, selected && styles.selected, (pressed || disabled) && { opacity: 0.72 }]} onPress={onPress}>
    <Text style={[styles.buttonText, selected && { color: colors.background }]}>{label}</Text>
  </Pressable>;
}

type PlannerProps = {
  trip: Trip;
  bottomPadding: number;
  canEdit: boolean;
  scope: Scope;
  onScope: (value: Scope) => void;
  onTrack: (stop: Stop) => void;
  onAdd: (pin: PickedLocation, day: number, destinationId?: string) => void;
  activityMenu?: string;
  onActivityMenu: (id: string) => void;
  renderActivityActions: (item: TripActivity) => React.ReactNode;
};

export function RoutePlanner({ trip, bottomPadding, canEdit, scope, onScope, onTrack, onAdd, activityMenu, onActivityMenu, renderActivityActions }: PlannerProps) {
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState<PickedLocation>();
  const [activityDay, setActivityDay] = useState(1);
  const [target, setTarget] = useState<string>();
  const [response, setResponse] = useState<{ key: string; result: RouteResult }>();
  const [busy, setBusy] = useState(false);
  const { height } = useWindowDimensions();
  const mode = trip.routeMode ?? "Road";
  const days = itineraryLength(trip);
  const { stops, missing } = useMemo(() => routeStops(trip, scope), [trip, scope]);
  const input = useMemo(() => ({ points: stops.map(({ lat, lng }) => ({ lat, lng })), mode }), [stops, mode]);
  const key = JSON.stringify(input);
  const estimate = useMemo(() => estimateRoute(input), [input]);
  const plan = response?.key === key ? response.result : estimate;
  const motion = useMotion();
  const list = useRef<ScrollView>(null);
  useEffect(() => { setTarget(undefined); }, [scope]);
  useEffect(() => {
    if (draft) list.current?.scrollTo({ y: 0, animated: motion });
  }, [draft, motion]);
  const day = typeof scope === "number" ? scope : 1;
  const supportsPaths = mode === "Road" || mode === "Walking";
  const canRequest = API_CONFIG.enabled && supportsPaths && stops.length >= 2 && stops.length <= 30;

  function stagePlace(place: PickedLocation) {
    setActivityDay(day);
    setDraft(place);
  }

  async function getPath() {
    setTarget(undefined);
    setBusy(true);
    try {
      setResponse({ key, result: await requestRoute(input) });
    } catch {
      setResponse({ key, result: { ...estimate, source: "fallback" } });
    } finally {
      setBusy(false);
    }
  }

  return <View style={{ flex: 1 }}>
    <View>
      <Canvas stops={stops} draft={draft} route={plan} height={Math.min(320, height * 0.33)}
        target={stops.find(stop => stop.id === target)} drop={canEdit ? stagePlace : undefined} />
      {canEdit && <Pressable testID="route-search" accessibilityRole="button" accessibilityLabel="Find a place"
        accessibilityHint="Search by name or coordinates"
        style={({ pressed }) => [styles.searchOverlay, pressed && styles.searchPressed]} onPress={() => setPicker(true)}>
        <Ionicons name="search" size={23} color={colors.textPrimary} />
      </Pressable>}
    </View>
    <ScrollView ref={list} style={{ flex: 1 }} contentContainerStyle={[styles.body, { paddingBottom: bottomPadding }]}>
      {canEdit && !draft && <Text style={styles.hint}>Hold the map to drop a pin.</Text>}
      {canEdit && draft && <View style={styles.card} testID="route-place-result">
        <Text accessibilityRole="header" style={styles.title}>{draft.short ?? draft.label}</Text>
        {draft.short && draft.short !== draft.label && <Text style={styles.hint}>{draft.label}</Text>}
        <Text style={styles.hint}>Choose an itinerary day</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {Array.from({ length: days }, (_, i) => i + 1).map(value => (
            <Button key={value} id={`route-add-day-${value}`} label={`Day ${value}`}
              selected={Math.min(activityDay, days) === value} onPress={() => setActivityDay(value)} />
          ))}
        </ScrollView>
        <View style={[styles.row, styles.wrap]}>
          <Button label={`Add activity to Day ${Math.min(activityDay, days)}`} id="route-add" selected onPress={() => {
            onAdd(draft, Math.min(activityDay, days));
            setDraft(undefined);
          }} />
          <Button label="Cancel" onPress={() => setDraft(undefined)} />
        </View>
      </View>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {(["destinations", "activities", ...Array.from({ length: days }, (_, i) => i + 1)] as Scope[]).map(value =>
          <Button key={value} id={"scope-" + value} selected={scope === value} onPress={() => onScope(value)}
            label={value === "destinations" ? "Destinations" : value === "activities" ? "All activities" : "Day " + value} />)}
      </ScrollView>
      {missing > 0 && <Text style={styles.hint}>{missing} without pins excluded. {scope === "destinations" ? "Pin them in Manage trip." : "Edit them in Plan to add pins."}</Text>}
      {stops.length < 2 ? <Text style={styles.hint}>Pin at least two stops to see distance and travel time.</Text> : <>
        <Text style={styles.title}>{formatDistance(plan.meters)} · {stops.length} stops</Text>
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {plan.source === "osrm" ? "Routed path · © OpenStreetMap contributors" :
            (plan.source === "fallback" ? "Routing unavailable. " : response?.key === key ? "No path provider configured. " : "") +
            "Straight-line distance between pins."}
        </Text>
        {canRequest && <Button label={busy ? "Planning…" : "Show route"}
          disabled={busy} id="route-plan" onPress={getPath} />}
        {stops.length > 30 && <Text style={styles.hint}>Choose a day with up to 30 stops for a routed path.</Text>}
      </>}
      {target && <Button label="Show full route" onPress={() => setTarget(undefined)} />}
      {stops.map((stop, index) => {
        const item = scope === "destinations" ? undefined : trip.activities.find(activity => activity.id === stop.id);
        return <View key={stop.id} style={styles.card}>
          <View style={[styles.row, { alignItems: "flex-start" }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Focus on ${stop.title}, ${statusLabel[stop.status]}`}
              style={{ minHeight: 48, flex: 1 }} onPress={() => setTarget(stop.id)}>
              <Text style={styles.title}>{index + 1}. {stop.title}</Text>
              <Text style={styles.hint}>{stop.day ? `Day ${stop.day} · ` : ""}{statusLabel[stop.status]}</Text>
              {stop.location && <Text style={styles.hint}>{stop.location}</Text>}
              {index > 0 && <Text style={styles.hint}>From previous pin · {formatDistance(plan.legs[index - 1].meters)}</Text>}
            </Pressable>
            {canEdit && item && <MoreButton id={`route-activity-actions-${index + 1}`} label={`Actions for ${item.title}`}
              expanded={activityMenu === item.id} onPress={() => onActivityMenu(item.id)} />}
          </View>
          {canEdit && scope === "destinations" && <>
            <Button label={stop.status === "completed" ? "Mark pending" : "Mark visited"}
              id={`route-track-${index + 1}`} onPress={() => onTrack(stop)} />
            <Button label="Add activity here" onPress={() => onAdd({ ...stop, short: stop.title, label: stop.location || stop.title }, day, stop.id)} />
          </>}
          {canEdit && item && renderActivityActions(item)}
        </View>;
      })}
    </ScrollView>
    <LocationPickerModal visible={canEdit && picker} nearby={picker ? tripPlaceSuggestions(trip) : undefined}
      selectResultOnTap onClose={() => setPicker(false)} onSelect={pin => {
      setPicker(false);
      stagePlace(pin);
    }} />
  </View>;
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  wrap: { flexWrap: "wrap" },
  searchOverlay: {
    position: "absolute", top: spacing.md, right: spacing.md, minWidth: 48, minHeight: 48,
    alignItems: "center", justifyContent: "center", borderRadius: radius.pill,
    backgroundColor: colors.backgroundAlt, borderWidth: 1, borderColor: colors.borderStrong,
    elevation: 4, shadowColor: "#000", shadowOpacity: 0.28, shadowRadius: 5, shadowOffset: { width: 0, height: 2 },
  },
  searchPressed: { backgroundColor: colors.surfaceElevated },
  card: { backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md, gap: spacing.sm },
  title: { color: colors.textPrimary, fontSize: 16, fontWeight: "700" },
  hint: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  button: { backgroundColor: colors.surfaceMuted, minHeight: 48, borderRadius: radius.sm, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  buttonText: { color: colors.textPrimary, fontWeight: "700" },
  selected: { backgroundColor: colors.mint },
});
