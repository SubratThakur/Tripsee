import { z } from "zod";
import { estimateRoute, routeResult, type PlanRequest, type RouteResult } from "@tripsee/shared";
import { fetchProvider } from "./provider.js";

const metrics = z.object({ distance: z.number().nonnegative(), duration: z.number().nonnegative() })
  .transform(({ distance, duration }) => ({ meters: Math.round(distance), seconds: Math.round(duration) }));

const osrm = z.object({
  code: z.literal("Ok"),
  routes: z.array(z.object({
    legs: z.array(metrics).max(29),
    geometry: z.object({
      type: z.literal("LineString"),
      coordinates: z.array(z.tuple([z.number(), z.number()])).min(2).max(10000),
    }),
  })).min(1),
});

export type Providers = { photon?: string; driving?: string; walking?: string };

export async function planRoute(request: PlanRequest, providers: Providers): Promise<RouteResult> {
  const { points, mode } = request;
  const base = mode === "Road" ? providers.driving : mode === "Walking" ? providers.walking : undefined;
  if (!base) return estimateRoute(request);
  try {
    const url = new URL(base);
    const profile = mode === "Road" ? "driving" : "walking";
    const path = points.map(({ lat, lng }) => lng.toFixed(6) + "," + lat.toFixed(6)).join(";");
    url.pathname = url.pathname.replace(/\/+$/, "") + "/route/v1/" + profile + "/" + path;
    url.search = "geometries=geojson&overview=simplified&steps=false&alternatives=false";
    const response = await fetchProvider(url, 1024 * 1024);
    const [route] = osrm.parse(response).routes;
    if (route.legs.length !== points.length - 1) throw new Error("Missing route legs");
    return routeResult.parse({
      source: "osrm",
      legs: route.legs,
      meters: route.legs.reduce((sum, leg) => sum + leg.meters, 0),
      seconds: route.legs.reduce((sum, leg) => sum + leg.seconds, 0),
      geometry: route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    });
  } catch {
    return { ...estimateRoute(request), source: "fallback" };
  }
}
