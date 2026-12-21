import { expect, test } from "vitest";
import { parsePlaces } from "../src/api/places";

test("search converts GeoJSON longitude first and skips invalid pins", () => {
  expect(parsePlaces({ features: [
    { geometry: { coordinates: [72, 15] }, properties: { name: "Goa", country: "India" } },
    { geometry: { coordinates: [0, 91] }, properties: { city: "Invalid" } },
    null,
  ] })).toEqual([{ short: "Goa", label: "Goa, India", lat: 15, lng: 72 }]);
  expect(() => parsePlaces({})).toThrow();
});
