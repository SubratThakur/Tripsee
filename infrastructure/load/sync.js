import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

const count = Number(__ENV.TEST_USERS);
export const options = {
  scenarios: { sync: { executor: "per-vu-iterations", vus: count, iterations: 1 } },
  thresholds: {
    checks: ["rate==1"], http_req_failed: ["rate==0"], iterations: ["count==" + count],
    http_req_duration: ["p(95)<1000"],
    ...(__ENV.TEST_MODE === "steady" ? { "http_req_duration{phase:refresh}": ["p(95)<500"] } : {}),
  },
};

const api = "http://127.0.0.1:" + Number(__ENV.TEST_PORT) + "/v1";
const base = api + "/sync";
const tokens = new SharedArray("sessions", () => JSON.parse(__ENV.TEST_TOKENS));

function pollChange(index, change) {
  return http.post(api + "/sharing/" + __ENV.TEST_SHARE_ID + "/polls", JSON.stringify(change), {
    headers: { Authorization: "Bearer " + tokens[index], "Content-Type": "application/json" },
  });
}

export function setup() {
  const created = pollChange(0, { op: "create", poll: { title: "Ferry?", type: "yesno", options: [] } });
  check(created, { "admin creates group poll": r => r.status === 200 });
  return { id: created.json("polls.0.id"), start: Date.now() + 2000 };
}

export function teardown({ id }) {
  const result = pollChange(0, { op: "close", id, decision: 0, decisionNote: "Ferry booked" });
  check(result, {
    "distinct ballots split evenly": r => r.status === 200 && r.json("polls.0.voterCount") === count &&
      r.json("polls.0.options").every(option => option.count === count / 2),
    "admin resolves tie": r => r.status === 200 && r.json("polls.0.decision") === 0 && !r.json("polls.0.canVote"),
  });
}

export default function ({ id, start }) {
  const headers = { Authorization: "Bearer " + tokens[__VU - 1], "Content-Type": "application/json" };
  if (__ENV.TEST_MODE !== "cold") {
    // Establish sessions gradually, then release all connected users together.
    sleep(__VU / count);
    const me = http.get(api + "/me", { headers });
    check(me, { "session ready before burst": r => r.status === 200 && Date.now() <= start });
    sleep(Math.max(0, (start - Date.now()) / 1000));
  }
  const vote = pollChange(__VU - 1, { op: "vote", id, choices: [__VU % 2] });
  check(vote, { "personal ballot": r => r.status === 200 && r.json("polls.0.myChoices.0") === __VU % 2 });
  const name = "Plan " + __VU;
  const now = new Date().toISOString();
  const points = [{ lat: 34.6937, lng: 135.5023 }, { lat: 35.0116, lng: 135.7681 }];
  const data = {
    id: "same-id", name, destination: "Osaka", visibility: "private", travelers: 1,
    createdBy: name, createdAt: now, likedBy: [], comments: [], members: [],
    destinations: [{ id: "osaka", name: "Osaka", ...points[0] }, { id: "kyoto", name: "Kyoto", ...points[1] }],
    totalDays: 2,
    activities: [
      { id: "a", day: 1, ...points[0], location: name, destinationId: "osaka", title: "Castle", category: "Museum", status: "planned" },
      { id: "b", day: 2, destinationId: "kyoto", title: "Garden", category: "Activity", status: "planned",
        confirmation: "confirmed", startTime: "09:30", durationMinutes: 60, travelMinutes: 15 },
    ],
    polls: [], tripExpenses: [], media: [],
  };
  const mutation = { id: "m", entity: "trip", op: "upsert", entityId: data.id, updatedAt: now, data };
  const push = http.post(base + "/mutations", JSON.stringify({ items: [mutation] }), { headers });
  check(push, { "write accepted": r => r.status === 200 && r.json("accepted.0") === "m" });
  if (push.status !== 200) return;
  const places = http.get(api + "/places/search?q=Castle", { headers });
  check(places, { "only own saved pin": r => r.status === 200 && r.json("places.0.label") === name });
  const route = http.post(api + "/routes/plan", JSON.stringify({ points, mode: "Road" }), { headers });
  check(route, { "route calculated": r => r.status === 200 && r.json("meters") > 0 && r.json("legs").length === 1 });
  let etag;
  for (let i = 0; i < 2; i++) {
    sleep(0.25);
    const pull = http.get(base + "/changes", { headers });
    if (pull.status !== 200) { check(pull, { "pull succeeded": () => false }); return; }
    etag = pull.headers.Etag;
    if (i === 0) {
      const share = api + "/sharing/" + pull.json("revisions.0.shareId");
      const guest = { Authorization: "Bearer " + tokens[__VU % tokens.length], "Content-Type": "application/json" };
      const invitation = http.post(share + "/invitations", JSON.stringify({ role: "traveler" }), { headers });
      check(invitation, { "invite traveler": r => r.status === 201 });
      const joined = http.post(api + "/sharing/accept", JSON.stringify({ token: invitation.json("token") }), { headers: guest });
      check(joined, { "redeem link": r => r.status === 200 });
      const view = http.get(share + "/itinerary", { headers: guest });
      check(view, { "read as traveler": r => r.status === 200 && r.json("role") === "traveler" });
      if (view.status !== 200) return;
      const activities = view.json("trip.activities");
      activities[1].notes = "Shared edit";
      activities[0].status = "completed";
      const saved = http.put(share + "/itinerary", JSON.stringify({ revision: view.json("revision"), activities, visitedDestinationIds: ["osaka"] }), { headers: guest });
      check(saved, { "save as traveler": r => r.status === 200 && r.json("revision") === 2 });
      const expenses = share + "/expenses";
      const ledger = http.get(expenses, { headers: guest });
      check(ledger, { "active participants": r => r.status === 200 && r.json("participants").length === 2 });
      if (ledger.status !== 200) return;
      const payer = ledger.json("actorId");
      const other = ledger.json("participants").find(p => p.id !== payer).id;
      const entry = { kind: "expense", category: "Food", title: "Lunch", amountMinor: 1001,
        paidBy: payer, sharedWith: [payer, other], splitType: "equal" };
      const posted = http.post(expenses, JSON.stringify({ revision: 0, change: { op: "add", entry } }), { headers: guest });
      check(posted, { "odd cent split": r => r.status === 200 && r.json("summary.settlements.0.amountMinor") === 500 });
      const ownerLedger = http.get(expenses, { headers });
      check(ownerLedger, { "owner sees shared debt": r => r.status === 200 && r.json("summary.settlements.0.from") === other
        && r.json("summary.totalMinor") === 1001 });
      const progress = http.get(share + "/progress", { headers });
      check(progress, {
        "activity progress": r => r.status === 200 && r.json("activities.percent") === 50 && r.json("activities.pending") === 1,
        "destination progress": r => r.status === 200 && r.json("destinations.visited") === 1 && r.json("revision") === 2,
      });
    }
    if (i === 1) check(pull, { "owner sees shared edit": r => r.json("trips.0.activities.1.notes") === "Shared edit" });
    check(pull, { "only own trip": r => r.status === 200 && r.json("trips").length === 1 && r.json("trips.0.name") === name,
      "route and day retained": r => r.status === 200 && r.json("trips.0.destinations.1.id") === "kyoto" &&
        r.json("trips.0.activities.1.day") === 2 && r.json("trips.0.activities.1.destinationId") === "kyoto",
    });
  }
  if (__ENV.TEST_MODE === "steady") {
    // Three refreshes per user on the mobile 20-second cadence, spread across each window.
    const tags = { phase: "refresh" };
    const polls = api + "/sharing/" + __ENV.TEST_SHARE_ID + "/polls";
    let choice = __VU % 2;
    for (let i = 0; i < 3; i++) {
      const target = start + 10000 + 20000 * (i + __VU / count);
      sleep(Math.max(0, (target - Date.now()) / 1000));
      const sync = http.get(base + "/changes", { headers: { ...headers, "If-None-Match": etag }, tags });
      check(sync, { "unchanged snapshot": r => !!etag && r.status === 304 && !r.body && r.headers.Etag === etag });
      // Every fifth user changes their vote each round. Both camps switch
      // equally often, keeping the expected final result deterministic.
      if (__VU % 5 === 0) {
        choice = 1 - choice;
        const update = http.post(polls, JSON.stringify({ op: "vote", id, choices: [choice] }), { headers, tags });
        check(update, { "vote changed": r => r.status === 200 && r.json("polls.0.myChoices.0") === choice });
      }
      const board = http.get(polls, { headers, tags });
      check(board, { "all votes visible": r => r.status === 200 && r.json("polls.0.voterCount") === count &&
        r.json("polls.0.myChoices.0") === choice });
    }
  }
}
