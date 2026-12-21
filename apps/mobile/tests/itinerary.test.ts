import { expect, test } from "vitest";
import { activitySchema, tripSchema, type TripActivity } from "@tripsee/shared";
import { currentDay, dateForDay, daysUntil, tripStatus } from "../src/core/dateUtils";
import { activityMinutes, moveActivityInDay, orderedPoints, removeDay, reorderDay, travelEstimate } from "../src/state/itinerary";

const museum: TripActivity = {
  id: "a", day: 1, title: "Museum", category: "Museum", status: "planned",
  lat: 0, lng: 0, startTime: "13:00",
};
const walk: TripActivity = { ...museum, id: "b", title: "Park", transport: "Walking", lng: 0.01, startTime: "09:00" };

test("map respects manual order within days and omits ideas and unpinned activities", () => {
  const ordered = orderedPoints([
    { ...museum, day: 2, id: "later" }, museum, walk,
    { ...museum, id: "idea", day: 0 }, { ...walk, id: "unmapped", lat: undefined },
  ]);
  expect(ordered.map(item => item.id)).toEqual(["a", "b", "later"]);
});

test("travel is only estimated between consecutive pins on the same scheduled day", () => {
  expect(travelEstimate(museum, walk)).toBe(13);
  expect(travelEstimate(museum, { ...walk, transport: "Road" })).toBe(2);
  expect(travelEstimate(museum, { ...walk, transport: "Train" })).toBe(1);
  expect(travelEstimate(museum, { ...walk, transport: "Flight" })).toBeUndefined();
  expect(travelEstimate(museum, { ...walk, day: 2 })).toBeUndefined();
  expect(travelEstimate(undefined, walk)).toBeUndefined();
  expect(travelEstimate({ ...museum, lat: undefined }, walk)).toBeUndefined();
});

test("clock times allow overnight activities, explicit estimates and legacy labels", () => {
  const overnight = { ...walk, startTime: "23:50", endTime: "00:20" };
  expect(activityMinutes(overnight)).toBe(30);
  expect(activityMinutes({ ...overnight, durationMinutes: 45 })).toBe(45);
  const legacy = { ...overnight, startTime: "late evening" };
  expect(activityMinutes(legacy)).toBeUndefined();
  expect(activitySchema.safeParse(legacy).success).toBe(true);
  expect(activitySchema.safeParse({ ...legacy, confirmation: "confirmed" }).success).toBe(false);
});

test("calendar days follow local midnight across month and daylight saving boundaries", () => {
  const trip = { startDate: "2028-03-11", endDate: "2028-03-13", totalDays: 3 };
  const before = new Date(2028, 2, 10, 23, 59);
  const last = new Date(2028, 2, 13, 23, 59);
  expect(daysUntil(trip.startDate, before)).toBe(1);
  expect(currentDay(trip, before)).toBe(1);
  expect(tripStatus(trip, before)).toBe("Upcoming");
  expect(tripStatus(trip, last)).toBe("Live");
  expect(currentDay(trip, last)).toBe(3);
  expect(tripStatus(trip, new Date(2028, 2, 14))).toBe("Completed");
  expect(dateForDay(trip, 0)).toBeNull();
  expect(dateForDay({ startDate: "2028-12-31" }, 2)).toBe("2029-01-01");
});

const dayTrip = tripSchema.parse({
  id: "day-structure", name: "Three days", destination: "Kandy", visibility: "private", travelers: 1,
  createdAt: "2026-01-01T00:00:00.000Z", createdBy: "Traveler",
  startDate: "2026-01-12", endDate: "2026-01-14", totalDays: 3,
  activities: [
    { ...museum, startTime: "09:00", endTime: "10:00" },
    { ...museum, day: 2, id: "lake" },
    { ...walk, startTime: "13:00", endTime: "14:30" },
  ],
  media: [{ id: "note", type: "note", day: 1, createdAt: "2026-01-01T00:00:00.000Z" }],
  likedBy: [], comments: [], members: [], polls: [], tripExpenses: [],
});

test("moving a day shifts adjacent days and keeps its activities and media together", () => {
  const moved = tripSchema.parse(reorderDay(dayTrip, 1, 3));
  expect(moved.activities.map(a => [a.id, a.day])).toEqual([["a", 3], ["lake", 1], ["b", 3]]);
  expect(moved.media[0].day).toBe(3);
  expect(moved.endDate).toBe(dayTrip.endDate);
  expect(reorderDay(moved, 3, 1)).toEqual(dayTrip);
  expect(reorderDay(dayTrip, 0, 2)).toBe(dayTrip);
});

test("deleting a day leaves its content unscheduled and shortens the dates", () => {
  const shortened = tripSchema.parse(removeDay(dayTrip, 1));
  expect(shortened.totalDays).toBe(2);
  expect(shortened.endDate).toBe("2026-01-13");
  expect(shortened.activities.map(a => a.day)).toEqual([0, 1, 0]);
  expect(shortened.media[0].day).toBe(0);
  const last = removeDay(shortened, 2);
  expect(removeDay(last, 1)).toBe(last);
});

test("moves swap matching day slots including optional times without touching other days", () => {
  const moved = tripSchema.parse(moveActivityInDay(dayTrip, "b", "up"));
  expect(moved.activities.map(a => [a.id, a.startTime, a.endTime])).toEqual([
    ["b", "09:00", "10:00"], ["lake", "13:00", undefined], ["a", "13:00", "14:30"],
  ]);
  expect(moveActivityInDay(moved, "b", "down")).toEqual(dayTrip);
  expect(moveActivityInDay(dayTrip, "lake", "up")).toBe(dayTrip);
  const untimed = { ...dayTrip, activities: dayTrip.activities.map(a => a.id === "b"
    ? { ...a, startTime: undefined, endTime: undefined } : a) };
  expect(moveActivityInDay(untimed, "b", "up").activities[2].startTime).toBeUndefined();
});
