import { expect, test, vi } from "vitest";
import { batchSchema, newPoll, pollResults, validBallot } from "@tripsee/shared";
import { privateBoard, setPrivateBallot } from "../src/state/privatePolls";
import { createActions, initialState } from "../src/state/usePersistedAppState";
import { buildPushItems } from "../src/sync/syncService";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

test("questions reject ambiguous options, unsupported text and past deadlines", () => {
  const base = { title: " Where? ", type: "single", options: [" Park ", "Café"] };
  expect(newPoll.parse(base)).toMatchObject({ title: "Where?", options: ["Park", "Café"] });
  for (const change of [{ options: [" Café", "CAFE\u0301 "] }, { options: ["A"] },
    { type: "yesno" }, { title: "x\u0000y" }, { deadline: "2000-01-01T00:00:00Z" }]) {
    expect(newPoll.safeParse({ ...base, ...change }).success).toBe(false);
  }
});

test("multiple choices count people once and preserve all tied leaders", () => {
  const labels = ["A", "B", "C"];
  expect(pollResults(labels, [[]]).leaders).toEqual([]);
  expect(pollResults(labels, [[0, 1], [0], [1, 2], []])).toEqual({
    voterCount: 3, leaders: [0, 1], options: [
      { label: "A", count: 2 }, { label: "B", count: 2 }, { label: "C", count: 1 },
    ],
  });
  for (const invalid of [[-1], [0, 0], [1.5], [3]]) expect(validBallot("multiple", 3, invalid)).toBe(false);
  expect(validBallot("single", 3, [0, 1])).toBe(false);
});

function planner() {
  let current: typeof initialState = { ...initialState, user: { fullName: "Lee", authMode: "email" } };
  const actions = createActions(update => { current = update(current); });
  actions.addTrip({ name: "Weekend", destination: "Port", travelers: 2, visibility: "private", createdBy: "Lee" });
  const trip = () => current.trips[0];
  return { actions, trip, batch: () => batchSchema.parse(JSON.parse(JSON.stringify({ items: buildPushItems(current) }))) };
}

test("offline votes replace, withdraw and freeze in the queued owner snapshot", () => {
  const { actions, trip, batch } = planner();
  const id = trip().id;
  actions.addTripPoll(id, { title: "Ferry?", type: "yesno", options: [] });
  const poll = trip().polls[0].id;
  const result = () => privateBoard(trip(), "Lee", true).polls[0];
  actions.voteTripPoll(id, poll, [0]);
  actions.voteTripPoll(id, poll, [1]);
  expect(result()).toMatchObject({ voterCount: 1, myChoices: [1], leaders: [1] });
  actions.voteTripPoll(id, poll, []);
  expect(result().voterCount).toBe(0);
  actions.voteTripPoll(id, poll, [0]);
  actions.closeTripPoll(id, poll, 0, " Booked ");
  actions.voteTripPoll(id, poll, [1]);
  actions.closeTripPoll(id, poll, 1);
  expect(result()).toMatchObject({ canVote: false, myChoices: [0], decision: 0, decisionNote: "Booked" });
  expect(batch().items).toMatchObject([{ data: { polls: [{ decision: 0, decisionNote: "Booked",
    options: [{ label: "Yes", voters: ["Lee"] }, { label: "No", voters: [] }] }] } }]);
  actions.deleteTripPoll(id, poll);
  expect(batch().items).toMatchObject([{ data: { polls: [] } }]);
});

test("private multi-select closes voting at the exact deadline without losing existing votes", () => {
  const { actions, trip } = planner();
  const end = Date.now() + 60000;
  actions.addTripPoll(trip().id, { title: "Stops", type: "multiple", options: ["Park", "Beach"],
    deadline: new Date(end).toISOString() });
  actions.voteTripPoll(trip().id, trip().polls[0].id, [0, 1]);
  const poll = trip().polls[0];
  expect(privateBoard(trip(), "Lee", true, end).polls[0]).toMatchObject({
    voterCount: 1, myChoices: [0, 1], canVote: false, canManage: true,
  });
  expect(setPrivateBallot(poll, "Lee", [], end)).toBe(poll);
});
