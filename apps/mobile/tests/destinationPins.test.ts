import { expect, test } from "vitest";
import { renameDestination, routeFields, setDestinationPin } from "../src/core/destinationFields";
import { isCoordinateQuery, pinText } from "../src/core/pin";
import { searchPlaces } from "../src/api/places";

test("a named place keeps its stable stop ID and full label until cleared or renamed", () => {
  const first = { id: "primary", name: "London" };
  const paris = { short: "Paris", label: "Paris, France", lat: 48.85, lng: 2.35 };
  const pinned = setDestinationPin(first, paris);
  expect(pinned).toEqual({ id: "primary", name: "Paris", location: "Paris, France", lat: 48.85, lng: 2.35 });
  expect(renameDestination(pinned, "Lyon")).toEqual({ id: "primary", name: "Lyon" });
  expect(setDestinationPin(pinned, null)).toEqual({ id: "primary", name: "Paris" });
  expect(routeFields([renameDestination(pinned, " Paris ")])).toEqual({ destination: "Paris", destinations: [pinned] });
});

test("coordinate pins keep custom names and refresh generated labels on drag", () => {
  const stop = { id: "visit", name: "" };
  const pin = { lat: 0, lng: 0, label: pinText(0, 0) };
  const next = { lat: -1, lng: 2, label: pinText(-1, 2) };
  const pinned = setDestinationPin(stop, pin);
  expect(setDestinationPin(pinned, next).name).toBe(next.label);
  expect(setDestinationPin({ ...stop, name: "Meeting spot" }, pin).name).toBe("Meeting spot");
});

test("coordinates use the local search path and reject out-of-range input", async () => {
  expect(isCoordinateQuery("Paris, France")).toBe(false);
  expect(isCoordinateQuery("-90, 180")).toBe(true);
  expect(await searchPlaces("-90, 180")).toMatchObject({ source: "local", places: [{ lat: -90, lng: 180 }] });
  expect(await searchPlaces("91, -181")).toEqual({ source: "local", places: [] });
});
