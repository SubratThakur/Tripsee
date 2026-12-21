import { estimateRoute, planRequest, routeResult, type PlanRequest, type RouteResult, placeResults, searchLocalPlaces, searchQuery, type PlaceResults } from "@tripsee/shared";
import { apiFetch } from "./client";
import { API_CONFIG } from "./config";

export { parsePlaces, type Place as GeoResult } from "@tripsee/shared";

export async function searchPlaces(query: string): Promise<PlaceResults> {
  const { q } = searchQuery.parse({ q: query });
  const places = searchLocalPlaces(q);
  if (!API_CONFIG.enabled || /^[+\d.\s,-]+$/.test(q)) return { places, source: "local" };
  try {
    return placeResults.parse(await apiFetch<unknown>("/places/search", { query: { q } }));
  } catch (error) {
    if (!places.length) throw error;
    return { places, source: "fallback" };
  }
}

export async function requestRoute(request: PlanRequest): Promise<RouteResult> {
  const body = planRequest.parse(request);
  if (!API_CONFIG.enabled) return estimateRoute(body);
  const result = routeResult.parse(await apiFetch<unknown>("/routes/plan", { method: "POST", body }));
  if (result.legs.length !== body.points.length - 1) throw new Error("Incomplete route");
  return result;
}
