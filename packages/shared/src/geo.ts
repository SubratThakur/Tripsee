import { z } from "zod";

export const coordinates = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Coordinates = z.infer<typeof coordinates>;
export const optionalPin = coordinates.partial().shape;
export const placeSchema = coordinates.extend({
  short: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(4096),
});
export type Place = z.infer<typeof placeSchema>;
export const searchQuery = z.strictObject({ q: z.string().trim().min(2).max(120) });
export const placeResults = z.strictObject({
  places: z.array(placeSchema).max(8),
  source: z.enum(["local", "photon", "fallback"]),
});
export type PlaceResults = z.infer<typeof placeResults>;

const cities: [string, string, number, number][] = [
  ["Mumbai", "India", 19.076, 72.8777], ["New Delhi", "India", 28.6139, 77.209],
  ["Bengaluru", "India", 12.9716, 77.5946], ["Kolkata", "India", 22.5726, 88.3639],
  ["Chennai", "India", 13.0827, 80.2707], ["Hyderabad", "India", 17.385, 78.4867],
  ["Jaipur", "India", 26.9124, 75.7873], ["Udaipur", "India", 24.5854, 73.7125],
  ["Panaji", "Goa, India", 15.4909, 73.8278], ["Kochi", "India", 9.9312, 76.2673],
  ["Paris", "France", 48.8566, 2.3522], ["Lyon", "France", 45.764, 4.8357],
  ["Geneva", "Switzerland", 46.2044, 6.1432], ["Lausanne", "Switzerland", 46.5197, 6.6323],
  ["Osaka", "Japan", 34.6937, 135.5023], ["Kyoto", "Japan", 35.0116, 135.7681],
  ["Tokyo", "Japan", 35.6762, 139.6503], ["London", "UK", 51.5074, -0.1278],
  ["Colombo", "Sri Lanka", 6.9271, 79.8612], ["Negombo", "Sri Lanka", 7.2094, 79.8382],
  ["Kandy", "Sri Lanka", 7.2906, 80.6337], ["Bentota", "Sri Lanka", 6.4211, 79.9989],
  ["New York", "USA", 40.7128, -74.006], ["Singapore", "Singapore", 1.3521, 103.8198],
];

function normalizePlace(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function oneEditApart(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return oneEditApart(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i === a.length) return true;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

function placeMatch(place: Place, term: string) {
  const name = normalizePlace(place.short);
  const label = normalizePlace(place.label);
  if (name === term) return 0;
  if (name.startsWith(term)) return 1;
  if (label.includes(term) || name.includes(term)) return 2;
  const words = (name + " " + label).split(" ");
  let fuzzy = false;
  for (const token of term.split(" ")) {
    if (words.some(word => word.startsWith(token))) continue;
    if (token.length < 4 || !words.some(word =>
      oneEditApart(token, word) || oneEditApart(token, word.slice(0, token.length)))) return Infinity;
    fuzzy = true;
  }
  return fuzzy ? 4 : 3;
}

const catalog: Place[] = cities.map(([short, country, lat, lng]) => ({ short, label: short + ", " + country, lat, lng }));

export function searchLocalPlaces(query: string, nearby: readonly Place[] = []): Place[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const pair = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))$/.exec(q);
  if (pair) {
    const point = coordinates.safeParse({ lat: Number(pair[1]), lng: Number(pair[2]) });
    return point.success ? [{ ...point.data, short: q, label: q }] : [];
  }
  const term = normalizePlace(q);
  if (term.length < 2 || /^[\d\s]+$/.test(term)) return [];
  const seen = new Set<string>();
  return [...nearby, ...catalog].map(place => ({ place, score: placeMatch(place, term) }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((a, b) => a.score - b.score)
    .flatMap(({ place }) => {
      const key = `${place.lat.toFixed(5)},${place.lng.toFixed(5)}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [place];
    }).slice(0, 8);
}

const photonFeature = z.object({
  geometry: z.object({ coordinates: z.tuple([coordinates.shape.lng, coordinates.shape.lat]) }),
  properties: z.record(z.string(), z.unknown()),
});

export function parsePlaces(data: unknown): Place[] {
  const { features } = z.object({ features: z.array(z.unknown()) }).parse(data);
  const places: Place[] = [];
  for (const raw of features.slice(0, 8)) {
    const feature = photonFeature.safeParse(raw);
    if (!feature.success) continue;
    const { geometry: { coordinates: [lng, lat] }, properties: p } = feature.data;
    const parts = [p.name, p.street, p.district, p.city, p.state, p.country]
      .filter((s): s is string => typeof s === "string" && Boolean(s.trim()));
    const place = placeSchema.safeParse({ short: parts[0], label: parts.join(", "), lat, lng });
    if (place.success) places.push(place.data);
  }
  return places;
}

export const routeMode = z.enum(["Road", "Walking", "Train", "Flight", "Ferry", "Boat"]);
export type RouteMode = z.infer<typeof routeMode>;
export const planRequest = z.strictObject({
  points: z.array(coordinates).min(2).max(30).describe("Pins in visit order, including the origin"),
  mode: routeMode,
});
export type PlanRequest = z.infer<typeof planRequest>;
const metrics = z.object({ meters: z.number().nonnegative(), seconds: z.number().nonnegative() });
export const routeResult = metrics.extend({
  source: z.enum(["osrm", "estimate", "fallback"]),
  legs: z.array(metrics).min(1).max(29),
  geometry: z.array(coordinates).min(2).max(10000),
});
export type RouteResult = z.infer<typeof routeResult>;

const rad = Math.PI / 180;
const speed: Record<RouteMode, number> = { Walking: 5, Road: 40, Train: 75, Flight: 750, Ferry: 30, Boat: 20 };

export function estimateLeg(a: Coordinates, b: Coordinates, mode: RouteMode) {
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) *
    Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  const meters = Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))));
  return { meters, seconds: Math.round(meters * 3.6 / speed[mode]) };
}

export function estimateRoute({ points, mode }: PlanRequest): RouteResult {
  const legs = points.slice(1).map((point, index) => estimateLeg(points[index], point, mode));
  return {
    source: "estimate", geometry: points, legs,
    meters: legs.reduce((sum, leg) => sum + leg.meters, 0),
    seconds: legs.reduce((sum, leg) => sum + leg.seconds, 0),
  };
}
