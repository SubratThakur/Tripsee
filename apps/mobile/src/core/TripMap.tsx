import Ionicons from "@expo/vector-icons/Ionicons";
import { useMotion } from "../theme/Motion";
import { statusLabel } from "../state/itinerary";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import MapView, { Marker, Polyline, type Region } from "./MapSurface";
import { coordinates, destinationsFor, estimateRoute, itineraryLength, type Coordinates, type RouteResult } from "@tripsee/shared";
import { API_CONFIG } from "../api/config";
import { requestRoute } from "../api/places";
import { groupPins, mapStops, pinDayLabel, pinKey, tripPlaceSuggestions, formatDistance, type Stop, type Scope } from "../state/route";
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
  route: RouteResult;
  refit: number;
  target?: Stop;
  draft?: PickedLocation;
  draftDay?: number;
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

function Canvas({ stops, height, route, target, draft, draftDay, drop, refit }: CanvasProps) {
  const motion = useMotion();
  const ref = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [width, setWidth] = useState(0);
  const markers = useMemo(() => groupPins(stops), [stops]);
  const line = useMemo(() => route.geometry.map(nativePoint), [route.geometry]);
  const points = useMemo(() => {
    if (draft) return [draft];
    if (target) return [target];
    return route.source === "osrm" ? [...stops, ...route.geometry] : stops;
  }, [draft, target, stops, route]);
  const region = useMemo(() => mapRegion(points, width && height ? width / height : 2), [points, width, height]);
  const { latitude, longitude, latitudeDelta, longitudeDelta } = region;
  useEffect(() => {
    if (!ready || !width) return;
    const multiple = points.some(p => p.lat !== points[0].lat || p.lng !== points[0].lng);
    // Native edge padding leaves room for marker heads, the search button and map attribution.
    // Keep the wrapped region for routes across the international date line.
    if (multiple && !points.some(p => Math.abs(p.lng - longitude) > 180)) {
      ref.current?.fitToCoordinates(points.map(nativePoint), {
        edgePadding: { top: 76, right: 80, bottom: 42, left: 62 }, animated: motion,
      });
    } else {
      ref.current?.animateToRegion({ latitude, longitude, latitudeDelta, longitudeDelta }, motion ? 460 : 0);
    }
  }, [ready, width, latitude, longitude, latitudeDelta, longitudeDelta, motion, points, refit]);

  return <View style={{ height }} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <MapErrorBoundary>
      <MapView ref={ref} testID="route-map" style={StyleSheet.absoluteFill}
        onMapReady={() => setReady(true)}
        initialRegion={region}
        onLongPress={drop ? event => {
          const { latitude: lat, longitude: lng } = event.nativeEvent.coordinate;
          if (coordinates.safeParse({ lat, lng }).success) drop({ lat, lng, label: pinText(lat, lng) });
        } : undefined}>
        {line.length > 1 && <>
          <Polyline coordinates={line} strokeWidth={5} strokeColor={colors.background} />
          <Polyline coordinates={line} strokeWidth={2.5} strokeColor={colors.gold}
            lineDashPattern={route.source === "osrm" ? undefined : [8, 5]} />
        </>}
        {markers.map(({ first: stop, number, count, label, fullLabel, days }) => {
          const title = count > 1 ? `${count} pins at this location` : `${number}. ${stop.title} · ${statusLabel[stop.status]}`;
          return (
            <Marker key={pinKey(stop)} coordinate={nativePoint(stop)} title={`${fullLabel} · ${title}`}
              description={count > 1 ? stop.title : stop.location} accessibilityLabel={`${stop.title}, ${fullLabel}, ${title}`}
              anchor={{ x: 0.5, y: 0.5 }}>
              <View style={[styles.dayPin, !days.size && styles.unscheduledPin]}>
                <Text style={styles.pinLabel} maxFontSizeMultiplier={1.2}>{label}</Text>
              </View>
            </Marker>
          );
        })}
        {draft && (
          <Marker coordinate={nativePoint(draft)} title={draftDay ? `Day ${draftDay} · ${draft.label}` : draft.label} zIndex={10}>
            {draftDay && <View style={[styles.dayPin, styles.draftPin]}>
              <Text style={styles.pinLabel} maxFontSizeMultiplier={1.2}>Day {draftDay}</Text>
            </View>}
          </Marker>
        )}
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
  onTrack: (destinationId: string) => void;
  onAdd: (pin: PickedLocation, day: number, destinationId?: string) => void;
  activityMenu?: string;
  onActivityMenu: (id: string) => void;
  refreshProps?: React.ComponentProps<typeof ScrollView>;
  renderActivityActions: (item: TripActivity) => React.ReactNode;
};

export function RoutePlanner({ trip, bottomPadding, canEdit, scope, onScope, onTrack, onAdd, activityMenu, onActivityMenu, renderActivityActions, refreshProps }: PlannerProps) {
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState<PickedLocation>();
  const [activityDay, setActivityDay] = useState(1);
  const [stopMenu, setStopMenu] = useState<string>();
  const [target, setTarget] = useState<string>();
  const [refit, setRefit] = useState(0);
  const [response, setResponse] = useState<{ key: string; result: RouteResult }>();
  const [busy, setBusy] = useState(false);
  const { height } = useWindowDimensions();
  const mode = trip.routeMode ?? "Road";
  const days = itineraryLength(trip);
  const { pins, stops, missing } = useMemo(() => mapStops(trip, scope), [trip, scope]);
  const unpinned = scope === "destinations" ? destinationsFor(trip).filter(d => d.lat == null || d.lng == null) : [];
  const input = useMemo(() => ({ points: stops.map(({ lat, lng }) => ({ lat, lng })), mode }), [stops, mode]);
  const key = JSON.stringify(input);
  const estimate = useMemo(() => estimateRoute(input), [input]);
  const plan = response?.key === key ? response.result : estimate;
  const motion = useMotion();
  const list = useRef<ScrollView>(null);
  useEffect(() => {
    setTarget(undefined);
    setStopMenu(undefined);
  }, [scope]);
  useEffect(() => {
    if (!canEdit) {
      setDraft(undefined);
      setStopMenu(undefined);
    }
  }, [canEdit]);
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
      {/* MapKit can drop custom annotations outside the previous day's viewport when switching scopes. */}
      <Canvas key={scope} stops={pins} refit={refit} draft={draft} draftDay={canEdit ? Math.min(activityDay, days) : undefined} route={plan} height={Math.min(320, height * 0.33)}
        target={pins.find(stop => pinKey(stop) === target)} drop={canEdit ? stagePlace : undefined} />
      <Pressable testID="route-search" accessibilityRole="button" accessibilityLabel="Find a place"
        accessibilityHint="Search by name or coordinates"
        style={({ pressed }) => [styles.searchOverlay, pressed && styles.searchPressed]} onPress={() => setPicker(true)}>
        <Ionicons name="search" size={23} color={colors.textPrimary} />
      </Pressable>
    </View>
    <ScrollView {...refreshProps} ref={list} style={{ flex: 1 }} contentContainerStyle={[styles.body, { paddingBottom: bottomPadding }]}>
      {canEdit && !draft && !pins.length && <Text style={styles.hint}>{Platform.OS === "web"
        ? "Search for a place to add it to the route." : "Find a place or hold the map to drop a pin."}</Text>}
      {draft && <View style={styles.card} testID="route-place-result">
        <Text accessibilityRole="header" style={styles.title}>{draft.short ?? draft.label}</Text>
        {draft.short && draft.short !== draft.label && <Text style={styles.hint}>{draft.label}</Text>}
        {canEdit && <>
        <Text style={styles.hint}>Choose an itinerary day</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {Array.from({ length: days }, (_, i) => i + 1).map(value => (
            <Button key={value} id={`route-add-day-${value}`} label={`Day ${value}`}
              selected={Math.min(activityDay, days) === value} onPress={() => setActivityDay(value)} />
          ))}
        </ScrollView>
        </>}
        <View style={[styles.row, styles.wrap]}>
          {canEdit && <Button label={`Add activity to Day ${Math.min(activityDay, days)}`} id="route-add" selected onPress={() => {
            onAdd(draft, Math.min(activityDay, days));
            setDraft(undefined);
          }} />}
          <Button label={canEdit ? "Cancel" : "Show full route"} onPress={() => setDraft(undefined)} />
        </View>
      </View>}
      {!draft && <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {(["all", "destinations", "activities", ...Array.from({ length: days }, (_, i) => i + 1)] as Scope[]).map(value =>
          <Button key={value} id={"scope-" + value} selected={scope === value} onPress={() => {
            setTarget(undefined);
            setRefit(n => n + 1);
            onScope(value);
          }}
            label={value === "all" ? "All pins" : value === "destinations" ? "Destinations" : value === "activities" ? "Activities" : "Day " + value} />)}
      </ScrollView>
      {missing > 0 && <Text style={styles.hint}>{missing} {missing === 1 ? "place has" : "places have"} no pin. {canEdit && (scope === "destinations" ? "Add pins in trip settings." : "Edit an activity to add a pin.")}</Text>}
      {stops.length < 2 ? null : <>
        <View style={styles.distanceCard}>
          <Text style={styles.title}>{formatDistance(plan.meters)} · {stops.length} {stops[0].day == null ? "destinations" : "activities"}</Text>
          <Text testID="route-distance" accessibilityLiveRegion="polite" style={styles.distanceText}>
            {plan.source === "osrm" ? "Routed path · © OpenStreetMap contributors" :
              (plan.source === "fallback" ? "Routing unavailable. " : response?.key === key ? "No path provider configured. " : "") +
              "Straight-line distance between pins"}
          </Text>
        </View>
        {canRequest && <Button label={busy ? "Planning…" : "Show route"}
          disabled={busy} id="route-plan" onPress={getPath} />}
        {stops.length > 30 && <Text style={styles.hint}>Choose a day with up to 30 stops for a routed path.</Text>}
      </>}
      {target && <Button label="Show full route" onPress={() => setTarget(undefined)} />}
      {pins.map((stop, index) => {
        const destination = stop.day == null;
        const item = destination ? undefined : trip.activities.find(activity => activity.id === stop.id);
        const key = pinKey(stop);
        const dayLabel = destination
          ? pinDayLabel(new Set(stop.destinationDays)).fullLabel
          : stop.day ? `Day ${stop.day}` : "Unscheduled";
        return <View key={key} style={styles.card}>
          <View style={[styles.row, { alignItems: "flex-start" }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Focus on ${stop.title}, ${dayLabel}, ${statusLabel[stop.status]}`}
              style={{ minHeight: 48, flex: 1 }} onPress={() => setTarget(key)}>
              <Text style={styles.title}>{index + 1}. {stop.title}</Text>
              <Text style={styles.hint}>{destination ? "Destination · " : ""}{dayLabel} · {statusLabel[stop.status]}</Text>
              {stop.location && <Text style={styles.hint}>{stop.location}</Text>}
              {index > 0 && index < stops.length && <Text style={styles.hint}>From previous pin · {formatDistance(plan.legs[index - 1].meters)}</Text>}
            </Pressable>
            {canEdit && destination && <MoreButton id={`route-stop-actions-${index + 1}`} label={`Actions for ${stop.title}`}
              expanded={stopMenu === stop.id} onPress={() => setStopMenu(stopMenu === stop.id ? undefined : stop.id)} />}
            {canEdit && item && <MoreButton id={`route-activity-actions-${index + 1}`} label={`Actions for ${item.title}`}
              expanded={activityMenu === item.id} onPress={() => onActivityMenu(item.id)} />}
          </View>
          {canEdit && destination && stopMenu === stop.id && <>
            <Button label={stop.status === "completed" ? "Mark pending" : "Mark visited"}
              id={`route-track-${index + 1}`} onPress={() => { setStopMenu(undefined); onTrack(stop.id); }} />
            <Button label="Add activity here" onPress={() => onAdd({ ...stop, short: stop.title, label: stop.location || stop.title }, day, stop.id)} />
          </>}
          {canEdit && item && renderActivityActions(item)}
        </View>;
      })}
      {unpinned.map((stop, index) => {
        const visited = trip.visitedDestinationIds?.includes(stop.id);
        return <View key={stop.id} style={styles.card}>
          <Text style={styles.title}>{stop.name}</Text>
          <Text style={styles.hint}>{visited ? "Visited" : "Pending"} · No pin</Text>
          {canEdit && <Button id={`unpin-track-${index + 1}`} label={visited ? "Mark pending" : "Mark visited"}
            onPress={() => onTrack(stop.id)} />}
        </View>;
      })}
      </>}
    </ScrollView>
    <LocationPickerModal visible={picker} previewOnly={!canEdit} nearby={picker ? tripPlaceSuggestions(trip) : undefined}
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
  dayPin: { backgroundColor: colors.mint, minHeight: 30, borderRadius: 15, paddingHorizontal: spacing.sm,
    borderWidth: 2, borderColor: colors.background, alignItems: "center", justifyContent: "center" },
  unscheduledPin: { backgroundColor: colors.textSecondary },
  draftPin: { backgroundColor: colors.gold },
  pinLabel: { color: colors.background, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  distanceCard: { gap: spacing.xs, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md },
  distanceText: { color: colors.textPrimary, fontSize: 15, lineHeight: 21 },
  hint: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  button: { backgroundColor: colors.surfaceMuted, minHeight: 48, borderRadius: radius.sm, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  buttonText: { color: colors.textPrimary, fontWeight: "700" },
  selected: { backgroundColor: colors.mint },
});
