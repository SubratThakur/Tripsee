import { parsePlaces, searchLocalPlaces, type Place, type PlaceResults } from "@tripsee/shared";
import type { Db } from "./db.js";
import { findSavedPlaces } from "./savedPlaces.js";
import { fetchProvider } from "./provider.js";

const limit = 8;

function uniquePlaces(places: Place[]) {
  const seen = new Set<string>();
  return places.filter(({ lat, lng }) => {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
}

async function photon(base: string, query: string) {
  const url = new URL(base);
  url.pathname = url.pathname.replace(/\/+$/, "") + "/api/";
  url.search = new URLSearchParams({ q: query, limit: String(limit) }).toString();
  return parsePlaces(await fetchProvider(url, 256 * 1024));
}

export async function searchPlaces(
  db: Db, ownerId: string, q: string, photonUrl?: string,
): Promise<PlaceResults> {
  const query = q.trim();
  const catalog = searchLocalPlaces(query);
  // Keep numeric pins (including compass and degree notation) on this server.
  const numericPin = /[0-9]/.test(query) && !/\p{L}/u.test(query.replace(/[NSEW]/gi, ""));
  const embeddedPin = /\d+\.\d+[,\s]+[+-]?\d+\.\d+/.test(query);
  if (numericPin || embeddedPin) {
    return { places: uniquePlaces(catalog), source: "local" };
  }
  const saved = await findSavedPlaces(db, ownerId, query);
  const local = uniquePlaces([...saved, ...catalog]);
  if (!photonUrl?.trim() || local.length === limit) return { places: local, source: "local" };

  try {
    const results = await photon(photonUrl, query);
    return { places: uniquePlaces([...local, ...results]), source: "photon" };
  } catch {
    return { places: local, source: "fallback" };
  }
}
