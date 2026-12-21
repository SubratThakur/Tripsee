import { isCoordinateQuery, pinText } from "./pin";
import { destinationsFor, itineraryLength, type Destination } from "@tripsee/shared";
import type { Trip } from "../state/types";
import { deriveEndDate } from "./dateUtils";

export function routeLabel(trip: Pick<Trip, "destination" | "destinations">) {
  return destinationsFor(trip).map(stop => stop.name).join(" → ");
}

export function emptyRoute(): Destination[] {
  return [{ id: "primary", name: "" }];
}

export function routeFields(stops: Destination[]) {
  const destinations = stops.map(stop => ({ ...stop, name: stop.name.trim() }));
  if (!destinations.length || destinations.length > 30 || destinations.some(stop => !stop.name || stop.name.length > 200)) {
    return "Enter 1–30 destinations with up to 200 characters each.";
  }
  return { destinations, destination: destinations[0].name };
}

export function durationFields(input: string, trip: Pick<Trip, "startDate" | "activities" | "media">) {
  const minDays = itineraryLength({ activities: trip.activities, media: trip.media });
  const totalDays = Number(input);
  if (!Number.isInteger(totalDays) || totalDays < minDays || totalDays > 365) {
    return `Enter ${minDays}–365 days to include all scheduled activities and media.`;
  }
  return { totalDays, endDate: trip.startDate ? deriveEndDate(trip.startDate, totalDays) : undefined };
}

export function renameDestination(stop: Destination, name: string): Destination {
  return name.trim() === stop.name.trim() ? { ...stop, name } : { id: stop.id, name };
}

export function setDestinationPin(
  stop: Destination,
  pin: { lat: number; lng: number; label: string; short?: string } | null,
): Destination {
  if (!pin) return { id: stop.id, name: stop.name };
  const previous = stop.name.trim();
  const generated = isCoordinateQuery(previous) || (stop.lat != null && stop.lng != null &&
    previous === pinText(stop.lat, stop.lng));
  const name = pin.short || (!generated && previous) || pin.label;
  return { id: stop.id, name, location: pin.label, lat: pin.lat, lng: pin.lng };
}
