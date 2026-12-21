import { clockTime, estimateLeg, itineraryLength } from "@tripsee/shared";
import { deriveEndDate } from "../core/dateUtils";
import type { Trip, TripActivity } from "./types";

type Point = TripActivity & { lat: number; lng: number };

function pinned(item: TripActivity): item is Point {
  return typeof item.lat === "number" && typeof item.lng === "number";
}

// Stable day sort preserves the user's sequence even if the times are out of order.
export function orderedPoints(activities: TripActivity[]): Point[] {
  return activities.filter((item): item is Point => item.day > 0 && pinned(item))
    .sort((left, right) => left.day - right.day);
}

/** Approximate from straight-line distance. Never store the estimate as a manual override. */
export function travelEstimate(previous: TripActivity | undefined, current: TripActivity) {
  const mode = current.transport;
  if (!previous || !current.day || previous.day !== current.day || !pinned(previous) || !pinned(current) ||
      (mode !== "Walking" && mode !== "Road" && mode !== "Train")) return;
  return Math.round(estimateLeg(previous, current, mode).seconds / 60);
}

function minutesSinceMidnight(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function activityMinutes(item: TripActivity): number | undefined {
  if (item.durationMinutes != null) return item.durationMinutes;
  const { startTime, endTime } = item;
  if (!startTime || !endTime || !clockTime.test(startTime) || !clockTime.test(endTime)) return;
  const delta = minutesSinceMidnight(endTime) - minutesSinceMidnight(startTime);
  return delta < 0 ? delta + 1440 : delta;
}

export const statusLabel = { planned: "Pending", completed: "Visited", skipped: "Skipped" } as const;

/** Move the day and its contents together while the calendar dates keep their order. */
export function reorderDay(trip: Trip, from: number, to: number): Trip {
  const count = itineraryLength(trip);
  if (![from, to].every(day => Number.isInteger(day) && day >= 1 && day <= count) || from === to) return trip;
  function move(day: number) {
    if (day === from) return to;
    if (from < to && day > from && day <= to) return day - 1;
    if (from > to && day >= to && day < from) return day + 1;
    return day;
  }
  return { ...trip, totalDays: count,
    endDate: trip.startDate ? deriveEndDate(trip.startDate, count) : trip.endDate,
    activities: trip.activities.map(item => ({ ...item, day: move(item.day) })),
    media: trip.media.map(item => ({ ...item, day: move(item.day) })),
  };
}

export function removeDay(trip: Trip, day: number): Trip {
  const count = itineraryLength(trip);
  if (!Number.isInteger(day) || day < 1 || day > count || count <= 1) return trip;
  const totalDays = count - 1;
  const move = (value: number) => value === day ? 0 : value > day ? value - 1 : value;
  return { ...trip, totalDays, endDate: trip.startDate ? deriveEndDate(trip.startDate, totalDays) : undefined,
    activities: trip.activities.map(item => ({ ...item, day: move(item.day) })),
    media: trip.media.map(item => ({ ...item, day: move(item.day) })),
  };
}

/** Swap adjacent activities into one another’s time slots, including overnight slots. */
export function moveActivityInDay(trip: Trip, activityId: string, direction: "up" | "down"): Trip {
  const index = trip.activities.findIndex(item => item.id === activityId);
  if (index < 0) return trip;
  const current = trip.activities[index];
  const step = direction === "up" ? -1 : 1;
  let neighborIndex = index + step;
  while (trip.activities[neighborIndex] && trip.activities[neighborIndex].day !== current.day) neighborIndex += step;
  const neighbor = trip.activities[neighborIndex];
  if (!neighbor) return trip;

  const activities = [...trip.activities];
  const hasLegacyTime = [current, neighbor].some(item =>
    [item.startTime, item.endTime].some(time => time && !clockTime.test(time)));
  const slot = ({ startTime, endTime }: TripActivity) => ({ startTime, endTime });
  if (current.day > 0 && !hasLegacyTime) {
    activities[index] = { ...neighbor, ...slot(current) };
    activities[neighborIndex] = { ...current, ...slot(neighbor) };
  } else {
    activities[index] = neighbor;
    activities[neighborIndex] = current;
  }
  return { ...trip, activities };
}
