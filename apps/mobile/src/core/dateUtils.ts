import { Trip } from "../state/types";

/** Format a Date as a local `YYYY-MM-DD` string (no timezone drift). */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parse a `YYYY-MM-DD` string as local midnight (avoids UTC off-by-one). */
export function parseISODate(iso: string): Date | null {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Add `days` to an ISO date string and return a new ISO date string. */
export function isoAddDays(iso: string, days: number): string {
  const base = parseISODate(iso) ?? new Date();
  base.setDate(base.getDate() + days);
  return toISODate(base);
}

/** e.g. "Fri, 18 Jul". Returns null for missing/invalid input. */
export function formatShortDate(iso?: string): string | null {
  if (!iso) return null;
  const d = parseISODate(iso);
  if (!d) return null;
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/** e.g. "18 Jul 2026". */
export function formatLongDate(iso?: string): string | null {
  if (!iso) return null;
  const d = parseISODate(iso);
  if (!d) return null;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** The calendar date for a given 1-based trip day, or null if the trip has no start date. */
export function dateForDay(trip: Pick<Trip, "startDate">, day: number): string | null {
  if (!trip.startDate || day < 1) return null;
  return isoAddDays(trip.startDate, day - 1);
}

/** Derive an end date from a start date + duration in days. */
export function deriveEndDate(startISO: string, totalDays?: number): string {
  const span = Math.max(1, totalDays ?? 1);
  return isoAddDays(startISO, span - 1);
}

/** Compare calendar labels, so daylight saving and UTC offsets cannot shift a day. */
export function daysUntil(iso: string, today = new Date()): number {
  return (Date.parse(iso) - Date.parse(toISODate(today))) / 86400000;
}

export function tripStatus(trip: Pick<Trip, "startDate" | "endDate">, today = new Date()) {
  if (!trip.startDate || !trip.endDate) return "Planning";
  const date = toISODate(today);
  if (date < trip.startDate) return "Upcoming";
  if (date > trip.endDate) return "Completed";
  return "Live";
}

export function currentDay(trip: Pick<Trip, "startDate" | "totalDays">, today = new Date()): number {
  const day = trip.startDate ? 1 - daysUntil(trip.startDate, today) : 1;
  return Math.min(Math.max(1, day), trip.totalDays ?? 365);
}
