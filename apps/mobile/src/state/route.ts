import { destinationsFor, placeSchema, type Coordinates } from "@tripsee/shared";
import type { Trip, TripActivity } from "./types";

export type Scope = "destinations" | "activities" | number;
export type Stop = Coordinates & { id: string; title: string; status: TripActivity["status"]; location?: string; day?: number };

export function routeStops(trip: Trip, scope: Scope) {
  const rows = scope === "destinations"
    ? destinationsFor(trip).map(d => ({
      ...d, title: d.name, status: trip.visitedDestinationIds?.includes(d.id) ? "completed" as const : "planned" as const,
    }))
    : trip.activities.filter(a => a.day > 0 && (scope === "activities" || a.day === scope))
        .sort((a, b) => a.day - b.day);
  const stops: Stop[] = [];
  for (const row of rows) {
    if (row.lat != null && row.lng != null) stops.push({ ...row, lat: row.lat, lng: row.lng });
  }
  return { stops, missing: rows.length - stops.length };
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
