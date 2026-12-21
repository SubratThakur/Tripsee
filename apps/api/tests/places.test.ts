import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Db } from "../src/db.js";
import { searchPlaces } from "../src/places.js";
import { findSavedPlaces } from "../src/savedPlaces.js";

vi.mock("../src/savedPlaces.js", () => ({ findSavedPlaces: vi.fn() }));
const db = {} as Db;
const provider = "https://geo.example.test/photon/";
const pin = { short: "Pier", label: "Pier & ferry", lat: -12, lng: 37 };
const request = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", request);
  vi.mocked(findSavedPlaces).mockResolvedValue([pin]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("saved places are owner-scoped and no provider is enabled by default", async () => {
  expect(await searchPlaces(db, "owner", "  Pier & ferry ")).toEqual({ places: [pin], source: "local" });
  expect(findSavedPlaces).toHaveBeenCalledWith(db, "owner", "Pier & ferry");
  expect(request).not.toHaveBeenCalled();
});

test("coordinates stay local even when a provider is configured", async () => {
  const result = await searchPlaces(db, "owner", "-12.25, 37.12", provider);
  expect(result.places[0]).toMatchObject({ lat: -12.25, lng: 37.12 });
  await searchPlaces(db, "owner", "48°51′N 2°21′E", provider);
  await searchPlaces(db, "owner", "Pin (-12.25, 37.12)", provider);
  expect(request).not.toHaveBeenCalled();
});

test("local results take precedence and exact coordinates are deduplicated", async () => {
  request.mockResolvedValue(Response.json({ features: [37, 38].map(lng => ({
    geometry: { type: "Point", coordinates: [lng, -12] }, properties: { name: "Pier" },
  })) }));
  const result = await searchPlaces(db, "owner", "Pier & ferry", provider);
  expect(result.source).toBe("photon");
  expect(result.places).toEqual([pin, expect.objectContaining({ lat: -12, lng: 38 })]);
  const [url, options] = request.mock.calls[0];
  expect(String(url)).toBe("https://geo.example.test/photon/api/?q=Pier+%26+ferry&limit=8");
  expect(options?.redirect).toBe("error");
  expect(options?.signal).toBeInstanceOf(AbortSignal);
});

test("eight unique local pins satisfy a search without external traffic", async () => {
  vi.mocked(findSavedPlaces).mockResolvedValue(Array.from({ length: 10 }, (_, lng) => ({ ...pin, lng })));
  const result = await searchPlaces(db, "owner", "Pier", provider);
  expect(result.places).toHaveLength(8);
  expect(request).not.toHaveBeenCalled();
});

test.each([
  ["network", () => Promise.reject(new Error("unreachable"))],
  ["timeout", () => Promise.reject(new DOMException("timeout", "TimeoutError"))],
  ["HTTP", () => Promise.resolve(new Response(null, { status: 503 }))],
  ["bad JSON", () => Promise.resolve(new Response("{"))],
  ["oversize", () => Promise.resolve(new Response(" ".repeat(262144) + '{"features":[]}'))],
] as const)("keeps local matches on %s failure", async (_, respond) => {
  request.mockImplementation(respond);
  expect(await searchPlaces(db, "owner", "Pier & ferry", provider)).toEqual({ places: [pin], source: "fallback" });
});
