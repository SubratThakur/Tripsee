import { destinationsFor, placeSchema, type Coordinates } from "@tripsee/shared";
import type { Trip, TripActivity } from "./types";

export type Scope = "all" | "destinations" | "activities" | number;
export type Stop = Coordinates & {
  id: string; title: string; status: TripActivity["status"]; location?: string;
  day?: number; destinationDays?: number[];
};

export function routeStops(trip: Trip, scope: Exclude<Scope, "all">) {
  const rows = scope === "destinations"
    ? destinationsFor(trip).map(d => ({
      ...d, title: d.name, status: trip.visitedDestinationIds?.includes(d.id) ? "completed" as const : "planned" as const,
      // Destination order isn't a schedule. Use linked visits and unassigned activities at this pin.
      destinationDays: trip.activities.filter(a => a.day > 0 && (a.destinationId === d.id ||
        (!a.destinationId && d.lat != null && d.lng != null && a.lat === d.lat && a.lng === d.lng)))
        .map(a => a.day),
    }))
    : trip.activities.filter(a => a.day > 0 && (scope === "activities" || a.day === scope))
        .sort((a, b) => a.day - b.day);
  const stops: Stop[] = [];
  for (const row of rows) {
    if (row.lat != null && row.lng != null) stops.push({ ...row, lat: row.lat, lng: row.lng });
  }
  return { stops, missing: rows.length - stops.length };
}

// Keep the route in visit order. Extra pins should never add detours to the distance.
export function mapStops(trip: Trip, scope: Scope) {
  if (scope !== "all") {
    const { stops, missing } = routeStops(trip, scope);
    return { pins: stops, stops, missing };
  }
  const destinations = routeStops(trip, "destinations").stops;
  const activities = routeStops(trip, "activities").stops;
  const ideas: Stop[] = [];
  for (const a of trip.activities) {
    if (a.day === 0 && a.lat != null && a.lng != null) ideas.push({ ...a, lat: a.lat, lng: a.lng });
  }
  const [stops, extra] = activities.length >= 2 || !destinations.length
    ? [activities, destinations] : [destinations, activities];
  return { pins: [...stops, ...extra, ...ideas], stops, missing: 0 };
}

export function pinKey(stop: Stop) {
  return (stop.day == null ? "destination-" : "activity-") + stop.id;
}

// A return visit or activity at a destination can occupy the exact same point.
export function groupPins(pins: Stop[]) {
  const groups = new Map<string, { first: Stop; number: number; count: number; days: Set<number> }>();
  pins.forEach((pin, index) => {
    const key = `${pin.lat},${pin.lng}`;
    const group = groups.get(key) ?? { first: pin, number: index + 1, count: 0, days: new Set<number>() };
    group.count++;
    if (pin.day) group.days.add(pin.day);
    pin.destinationDays?.forEach(day => group.days.add(day));
    groups.set(key, group);
  });
  return Array.from(groups.values(), group => ({ ...group, ...pinDayLabel(group.days) }));
}

export function pinDayLabel(days: Set<number>) {
  if (!days.size) return { label: "No day", fullLabel: "Unscheduled" };
  const sorted = [...days].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    while (sorted[i + 1] === sorted[i] + 1) i++;
    ranges.push(start === sorted[i] ? String(start) : `${start}–${sorted[i]}`);
  }
  const fullLabel = (days.size === 1 ? "Day " : "Days ") + ranges.join(", ");
  const label = fullLabel.length <= 12 ? fullLabel : `Day ${sorted[0]} +${days.size - 1}`;
  return { label, fullLabel };
}

export function tripPlaceSuggestions(trip: Trip) {
  return [...destinationsFor(trip), ...trip.activities].flatMap(item => {
    const name = "name" in item ? item.name : item.title;
    const place = placeSchema.safeParse({ short: name, label: item.location || name, lat: item.lat, lng: item.lng });
    return place.success ? [place.data] : [];
  });
}

export function formatDistance(meters: number) {
  return meters < 1000 ? meters + " m" : (meters / 1000).toFixed(1) + " km";
}

export function formatLeg({ meters, seconds }: { meters: number; seconds: number }) {
  const minutes = Math.round(seconds / 60);
  const duration = minutes >= 60 ? Math.floor(minutes / 60) + " h " + minutes % 60 + " min" : minutes + " min";
  return formatDistance(meters) + " · " + duration;
}
