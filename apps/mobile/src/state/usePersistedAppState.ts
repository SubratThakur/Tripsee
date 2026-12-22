import { setPrivateBallot } from "./privatePolls";
import { moveActivityInDay, removeDay, reorderDay } from "./itinerary";
import { destinationsFor, itineraryLength, newPoll, pollLabels, type NewPoll } from "@tripsee/shared";
import { deriveEndDate } from "../core/dateUtils";
import { mergeAccount, normalizeTrip, reconcile } from "./reconcile";
import type { AccountSession, PullChangesResponse } from "../api/tripsApi";
import { API_CONFIG, getAuthToken, IS_BROWSER } from "../api/config";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useState } from "react";
import { resolveCoverImage } from "../theme/coverImages";
import {
  AppState,
  Expense,
  ItineraryItem,
  LiveActivity,
  MediaItem,
  Mutation,
  MutationEntity,
  MutationOp,
  Poll,
  Role,
  Trip,
  TripActivity,
  TripComment,
  TripExpense,
  TripMedia,
  TripMember,
  TripPoll,
  UserProfile,
} from "./types";

const STORAGE_KEY = "tripsee.app.state.v2";

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Appends a change to the local write-behind outbox, coalescing by
 * `dedupeKey` so repeated edits to the same entity collapse into one
 * pending mutation (architecture doc: deduplicate before sending).
 */
function queueMutation(state: AppState, entity: MutationEntity, op: MutationOp, entityId: string): AppState {
  const dedupeKey = `${entity}:${entityId}`;
  const mutation: Mutation = {
    id: makeId("mut"),
    entity,
    op,
    entityId,
    dedupeKey,
    createdAt: new Date().toISOString(),
  };
  return { ...state, outbox: [...state.outbox.filter((m) => m.dedupeKey !== dedupeKey), mutation] };
}

export const initialState: AppState = {
  trips: [],
  itineraryItems: [
    { id: "i1", title: "Breakfast", time: "08:00", category: "Food" },
    { id: "i2", title: "Museum Visit", time: "10:30", category: "Attraction" },
  ],
  polls: [
    {
      id: "p1",
      title: "Where should we go tonight?",
      options: [
        { id: "o1", label: "Shibuya Sky", votes: 4 },
        { id: "o2", label: "Tokyo Tower", votes: 2 },
      ],
    },
  ],
  expenses: [{ id: "e1", title: "Taxi", amount: 1200, paidBy: "You" }],
  liveActivities: [
    { id: "l1", title: "Louvre Museum", status: "completed" },
    { id: "l2", title: "Evening Cruise", status: "upcoming" },
  ],
  mediaItems: [{ id: "m1", day: "Day 1 - City Center", photos: 18, videos: 3 }],
  qualityChecks: [
    { id: "q1", label: "Crash-free sessions target >= 99%", done: true },
    { id: "q2", label: "Offline queue retry logic verified", done: true },
    { id: "q3", label: "Role-based permissions test pass", done: false },
  ],
  diagnostics: {
    theme: "Midnight Explorer",
    syncMode: "Batched (20s + on leave)",
    buildFlavor: "Development",
    lastLocalSync: "Just now",
  },
  preferences: {
    pushNotifications: true,
    publicProfile: true,
    currency: "INR",
  },
  outbox: [],
};

const seedTrips: Trip[] = [
  {
    id: "t1",
    name: "Goa Friends Getaway",
    destination: "Goa, India",
    totalDays: 4,
    startDate: "2026-07-18",
    endDate: "2026-07-21",
    tripType: "Group",
    visibility: "public",
    travelers: 5,
    budget: "22000",
    summary: "Beach hopping, a sunset cruise, and the best seafood shacks with college friends.",
    coverImage: resolveCoverImage("Goa"),
    createdBy: "Riya",
    createdAt: "2026-06-30T10:15:00.000Z",
    likedBy: ["Aman", "Priya"],
    comments: [
      { id: "c1", author: "Aman", message: "Candolim sunset plan is perfect.", createdAt: "2026-06-30T12:10:00.000Z" },
    ],
    members: [
      { id: "m1", name: "Riya", role: "admin" },
      { id: "m2", name: "Aman", role: "traveler" },
      { id: "m3", name: "Priya", role: "traveler" },
      { id: "m4", name: "Sana", role: "traveler" },
      { id: "m5", name: "Dev", role: "follower" },
    ],
    activities: [
      { id: "a1", day: 1, title: "Flight to Goa", category: "Flight", startTime: "09:00", location: "Dabolim Airport", lat: 15.3808, lng: 73.8314, transport: "Flight", status: "planned" },
      { id: "a2", day: 1, title: "Hotel check-in", category: "Hotel", startTime: "13:00", location: "Candolim", lat: 15.5169, lng: 73.7627, transport: "Road", status: "planned" },
      { id: "a3", day: 1, title: "Baga Beach sunset", category: "Beach", startTime: "17:30", location: "Baga Beach", lat: 15.5553, lng: 73.7517, transport: "Walking", status: "planned" },
      { id: "a4", day: 2, title: "Water sports", category: "Activity", startTime: "10:00", location: "Calangute", lat: 15.5439, lng: 73.7553, status: "planned" },
      { id: "a5", day: 2, title: "Sunset cruise", category: "Activity", startTime: "18:00", location: "Panjim Jetty", lat: 15.4989, lng: 73.8278, transport: "Boat", status: "planned" },
    ],
    polls: [
      {
        id: "pl1",
        title: "Which beach first?",
        type: "single",
        createdBy: "Riya",
        createdAt: "2026-06-30T11:00:00.000Z",
        options: [
          { id: "plo1", label: "Baga", voters: ["Riya", "Aman"] },
          { id: "plo2", label: "Palolem", voters: ["Priya"] },
          { id: "plo3", label: "Anjuna", voters: [] },
        ],
      },
      {
        id: "pl2",
        title: "Rent scooters?",
        type: "yesno",
        createdBy: "Aman",
        createdAt: "2026-06-30T11:20:00.000Z",
        options: [
          { id: "plo4", label: "Yes", voters: ["Aman", "Sana"] },
          { id: "plo5", label: "No", voters: [] },
        ],
      },
    ],
    tripExpenses: [
      {
        id: "ex1",
        title: "Airport cab",
        amount: 1500,
        category: "Taxi",
        paidBy: "Riya",
        sharedWith: ["Riya", "Aman", "Priya", "Sana"],
        splitType: "equal",
        createdAt: "2026-06-30T13:30:00.000Z",
      },
      {
        id: "ex2",
        title: "Seafood dinner",
        amount: 4000,
        category: "Food",
        paidBy: "Aman",
        sharedWith: ["Riya", "Aman", "Priya", "Sana"],
        splitType: "equal",
        createdAt: "2026-06-30T20:30:00.000Z",
      },
    ],
    media: [
      { id: "md1", day: 1, type: "photo", caption: "Beach vibes", createdAt: "2026-06-30T18:00:00.000Z" },
      { id: "md2", day: 1, type: "note", caption: "Best sunset of the year!", createdAt: "2026-06-30T18:30:00.000Z" },
    ],
  },
  {
    id: "t2",
    name: "Himachal Road Trip",
    destination: "Kasol, Manali",
    totalDays: 6,
    tripType: "Road Trip",
    visibility: "public",
    travelers: 3,
    budget: "34000",
    summary: "A slow-travel mountain route with riverside cafes, easy hikes, and cosy stays.",
    coverImage: resolveCoverImage("Manali"),
    createdBy: "Kunal",
    createdAt: "2026-07-02T05:40:00.000Z",
    likedBy: [],
    comments: [],
    members: [
      { id: "m1", name: "Kunal", role: "admin" },
      { id: "m2", name: "Isha", role: "traveler" },
      { id: "m3", name: "Rohit", role: "traveler" },
    ],
    activities: [
      { id: "a1", day: 1, title: "Drive to Kasol", category: "Activity", startTime: "07:00", location: "Bhuntar", lat: 31.8847, lng: 77.1587, transport: "Road", status: "planned" },
      { id: "a2", day: 1, title: "Riverside cafe", category: "Restaurant", startTime: "16:00", location: "Kasol", lat: 32.0106, lng: 77.3152, status: "planned" },
    ],
    polls: [],
    tripExpenses: [
      {
        id: "ex1",
        title: "Fuel",
        amount: 6000,
        category: "Fuel",
        paidBy: "Kunal",
        sharedWith: ["Kunal", "Isha", "Rohit"],
        splitType: "equal",
        createdAt: "2026-07-02T08:00:00.000Z",
      },
    ],
    media: [],
  },
  {
    id: "t3",
    name: "Kyoto in Cherry Blossom",
    destination: "Kyoto, Japan",
    totalDays: 7,
    tripType: "International",
    visibility: "public",
    travelers: 2,
    budget: "180000",
    summary: "Temples at dawn, bamboo groves, tea houses and sakura-lined canals.",
    coverImage: resolveCoverImage("Tokyo"),
    createdBy: "Meera",
    createdAt: "2026-07-04T04:20:00.000Z",
    likedBy: ["Riya"],
    comments: [
      { id: "c2", author: "Riya", message: "Adding Arashiyama to my list!", createdAt: "2026-07-04T09:00:00.000Z" },
    ],
    members: [
      { id: "m1", name: "Meera", role: "admin" },
      { id: "m2", name: "Kabir", role: "traveler" },
    ],
    activities: [
      { id: "a1", day: 1, title: "Fushimi Inari Shrine", category: "Activity", startTime: "07:00", location: "Fushimi", lat: 34.9671, lng: 135.7727, status: "planned" },
      { id: "a2", day: 1, title: "Arashiyama Bamboo Grove", category: "Hiking", startTime: "11:00", location: "Arashiyama", lat: 35.0170, lng: 135.6710, status: "planned" },
    ],
    polls: [],
    tripExpenses: [],
    media: [],
  },
];

function accountStorageKey(userId: string) {
  return `${STORAGE_KEY}:${API_CONFIG.baseUrl}:${userId}`;
}

export function removeStoredAccount(userId: string) {
  return AsyncStorage.removeItem(accountStorageKey(userId));
}

export function usePersistedAppState(session?: AccountSession) {
  const storageKey = session ? accountStorageKey(session.userId) : STORAGE_KEY;
  const persist = !session || !IS_BROWSER;
  const [attempt, setAttempt] = useState(0);
  const [storageError, setStorageError] = useState<string>();
  const [state, setState] = useState<AppState>(initialState);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    async function hydrate() {
      try {
        const raw = persist ? await AsyncStorage.getItem(storageKey) : null;
        const parsed = raw ? JSON.parse(raw) as AppState : initialState;
        if (parsed.outbox != null && !Array.isArray(parsed.outbox)) throw new Error("Invalid pending edits");
        const trips = !session && !raw ? seedTrips : parsed.trips ?? [];
        const hydrated = {
          ...initialState,
          ...parsed,
          trips: trips.map(normalizeTrip),
          preferences: { ...initialState.preferences, ...parsed.preferences },
          outbox: parsed.outbox ?? [],
        };
        setState(session ? mergeAccount(hydrated, session) : hydrated);
        setIsHydrated(true);
      } catch {
        setStorageError("Couldn’t read your saved trips");
      }
    }
    void hydrate();
  }, [storageKey, session, attempt, persist]);

  useEffect(() => {
    if (!isHydrated || !persist) return;
    AsyncStorage.setItem(storageKey, JSON.stringify(state))
      .then(() => setStorageError(undefined))
      .catch(() => setStorageError("Device storage unavailable. Changes may be lost on restart."));
  }, [state, isHydrated, storageKey, persist]);

  // A native confirmation or picker can finish after the network drops.
  const actions = useMemo(() => createActions(update => {
    if (!session || session.token === getAuthToken()) setState(update);
  }), [session]);
  function retryHydration() {
    setStorageError(undefined);
    setAttempt(value => value + 1);
  }
  return { state, actions, isHydrated, storageError, retryHydration };
}

export function createActions(setState: (update: (state: AppState) => AppState) => void) {
    const updateTrip = (tripId: string, updater: (trip: Trip, currentName: string) => Trip) =>
      setState((prev) => {
        const index = prev.trips.findIndex(trip => trip.id === tripId);
        if (index < 0) return prev;
        const current = prev.trips[index];
        const next = updater(current, prev.user?.fullName || "You");
        if (current === next) return prev;
        const trips = prev.trips.slice();
        trips[index] = { ...next, updatedAt: new Date().toISOString() };
        return queueMutation({ ...prev, trips }, "trip", "upsert", tripId);
      });

    const updatePoll = (tripId: string, pollId: string, apply: (poll: TripPoll, name: string) => TripPoll) =>
      updateTrip(tripId, (trip, name) => {
        const index = trip.polls.findIndex(p => p.id === pollId);
        if (index < 0) return trip;
        const next = apply(trip.polls[index], name);
        if (next === trip.polls[index]) return trip;
        const polls = trip.polls.slice();
        polls[index] = next;
        return { ...trip, polls };
      });

    return {
      saveUser(user: UserProfile) {
        setState((prev) => queueMutation({ ...prev, user }, "user", "upsert", "me"));
      },
      updatePreferences(patch: Partial<AppState["preferences"]>) {
        setState((prev) =>
          queueMutation({ ...prev, preferences: { ...prev.preferences, ...patch } }, "preferences", "upsert", "me")
        );
      },
      addTrip(
        input: Omit<
          Trip,
          "id" | "createdBy" | "createdAt" | "likedBy" | "comments" | "members" | "activities" | "polls" | "tripExpenses" | "media"
        > &
          Partial<Trip>
      ) {
        const id = makeId("trip");
        setState((prev) => {
          const creator = input.createdBy ?? prev.user?.fullName ?? "You";
          const createdAt = input.createdAt ?? new Date().toISOString();
          const trip = normalizeTrip({
            ...input,
            currency: input.currency ?? "INR",
            id,
            coverImage: resolveCoverImage(input.destination, input.coverImage),
            createdBy: creator,
            createdAt,
            updatedAt: createdAt,
            likedBy: input.likedBy ?? [],
            comments: input.comments ?? [],
            members: input.members ?? [{ id: "owner", name: creator, role: "admin" }],
            activities: input.activities ?? [],
            polls: input.polls ?? [],
            tripExpenses: input.tripExpenses ?? [],
            media: input.media ?? [],
          } as Trip);
          return queueMutation({ ...prev, trips: [trip, ...prev.trips] }, "trip", "upsert", id);
        });
      },
      deleteTrip(tripId: string) {
        setState(prev => queueMutation({
          ...prev,
          trips: prev.trips.filter(t => t.id !== tripId),
        }, "trip", "delete", tripId));
      },
      updateTripMeta(tripId: string, patch: Partial<Trip>) {
        updateTrip(tripId, trip => {
          const updated = { ...trip, ...patch };
          if (patch.destinations) {
            const ids = new Set(patch.destinations.map(stop => stop.id));
            updated.visitedDestinationIds = updated.visitedDestinationIds?.filter(id => ids.has(id));
            updated.activities = updated.activities.map(activity =>
              activity.destinationId && !ids.has(activity.destinationId) ? { ...activity, destinationId: undefined } : activity);
          }
          return updated;
        });
      },
      extendTrip(tripId: string) {
        updateTrip(tripId, trip => {
          const totalDays = (trip.totalDays ?? itineraryLength(trip)) + 1;
          if (totalDays > 365) return trip;
          return {
            ...trip, totalDays,
            endDate: trip.startDate ? deriveEndDate(trip.startDate, totalDays) : undefined,
          };
        });
      },
      moveTripDay(tripId: string, from: number, to: number) {
        updateTrip(tripId, trip => reorderDay(trip, from, to));
      },
      deleteTripDay(tripId: string, day: number) {
        updateTrip(tripId, trip => removeDay(trip, day));
      },
      togglePublish(tripId: string) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          visibility: trip.visibility === "public" ? "private" : "public",
        }));
      },
      toggleTripLike(tripId: string) {
        setState((prev) => {
          const currentUser = prev.user?.fullName || "You";
          const now = new Date().toISOString();
          const trips = prev.trips.map((trip) => {
            if (trip.id !== tripId) return trip;
            const hasLiked = trip.likedBy.includes(currentUser);
            return {
              ...trip,
              likedBy: hasLiked ? trip.likedBy.filter((n) => n !== currentUser) : [currentUser, ...trip.likedBy],
              updatedAt: now,
            };
          });
          return queueMutation({ ...prev, trips }, "trip", "upsert", tripId);
        });
      },
      addTripComment(tripId: string, message: string) {
        setState((prev) => {
          const trimmed = message.trim();
          if (!trimmed) return prev;
          const now = new Date().toISOString();
          const comment: TripComment = {
            id: makeId("cm"),
            author: prev.user?.fullName || "You",
            message: trimmed,
            createdAt: now,
          };
          const trips = prev.trips.map((trip) =>
            trip.id === tripId ? { ...trip, comments: [...trip.comments, comment], updatedAt: now } : trip
          );
          return queueMutation({ ...prev, trips }, "trip", "upsert", tripId);
        });
      },

      /* ---------- Itinerary ---------- */
      addActivity(tripId: string, activity: Omit<TripActivity, "id" | "status"> & { status?: TripActivity["status"] }) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          activities: [...trip.activities, { ...activity, id: makeId("act"), status: activity.status ?? "planned" }],
        }));
      },
      updateActivity(tripId: string, activityId: string, patch: Partial<TripActivity>) {
        updateTrip(tripId, trip => {
          const current = trip.activities.find(a => a.id === activityId);
          if (!current) return trip;
          const edited = { ...current, ...patch, id: activityId };
          // Day changes append to the target day. In-place edits retain their position.
          const activities = current.day === edited.day
            ? trip.activities.map(a => a === current ? edited : a)
            : [...trip.activities.filter(a => a !== current), edited];
          return { ...trip, activities };
        });
      },
      deleteActivity(tripId: string, activityId: string) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          activities: trip.activities.filter((a) => a.id !== activityId),
        }));
      },
      toggleDestinationVisit(tripId: string, destinationId: string) {
        updateTrip(tripId, trip => {
          if (!destinationsFor(trip).some(stop => stop.id === destinationId)) return trip;
          const visited = trip.visitedDestinationIds ?? [];
          return { ...trip, visitedDestinationIds: visited.includes(destinationId)
            ? visited.filter(id => id !== destinationId) : [...visited, destinationId] };
        });
      },
      setActivityStatus(tripId: string, activityId: string, status: TripActivity["status"]) {
        updateTrip(tripId, trip => {
          const activity = trip.activities.find(a => a.id === activityId);
          if (!activity || activity.status === status) return trip;
          return { ...trip, activities: trip.activities.map(a => a === activity ? { ...a, status } : a) };
        });
      },
      moveActivity(tripId: string, activityId: string, dir: "up" | "down") {
        updateTrip(tripId, trip => moveActivityInDay(trip, activityId, dir));
      },

      /* ---------- Travelers ---------- */
      addMember(tripId: string, member: Omit<TripMember, "id">) {
        updateTrip(tripId, (trip) => {
          const exists = trip.members.some((m) => m.name.toLowerCase() === member.name.toLowerCase());
          if (exists || !member.name.trim()) return trip;
          return { ...trip, members: [...trip.members, { ...member, id: makeId("mem") }] };
        });
      },
      updateMemberRole(tripId: string, memberId: string, role: Role) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          members: trip.members.map((m) => (m.id === memberId ? { ...m, role } : m)),
        }));
      },
      removeMember(tripId: string, memberId: string) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          members: trip.members.filter((m) => m.id !== memberId),
        }));
      },

      /* ---------- Polls ---------- */
      addTripPoll(tripId: string, input: NewPoll) {
        const parsed = newPoll.safeParse(input);
        if (!parsed.success) return;
        const poll = parsed.data;
        const id = makeId("poll");
        const createdAt = new Date().toISOString();
        updateTrip(tripId, (trip, creator) => {
          const built: TripPoll = {
            ...poll, id, createdBy: creator, createdAt,
            options: pollLabels(poll).map((label, i) => ({ id: `${id}-${i}`, label, voters: [] })),
          };
          return { ...trip, polls: [built, ...trip.polls] };
        });
      },
      voteTripPoll(tripId: string, pollId: string, vote: string | number[]) {
        const now = Date.now();
        updatePoll(tripId, pollId, (poll, voter) => {
          if (typeof vote !== "string") return setPrivateBallot(poll, voter, vote, now);
          const index = poll.options.findIndex(o => o.id === vote);
          if (index < 0) return poll;
          const choices = poll.type === "multiple" ? poll.options.flatMap((o, i) =>
            i !== index && o.voters.includes(voter) ? [i] : []) : [];
          if (!poll.options[index].voters.includes(voter)) choices.push(index);
          return setPrivateBallot(poll, voter, choices, now);
        });
      },
      closeTripPoll(tripId: string, pollId: string, decision?: number, decisionNote?: string) {
        const closedAt = new Date().toISOString();
        updatePoll(tripId, pollId, poll => {
          if (poll.closedAt || (decision !== undefined && !poll.options[decision]) || (decisionNote?.length ?? 0) > 1000) return poll;
          return { ...poll, closedAt, decision, decisionNote: decisionNote?.trim() || undefined };
        });
      },
      deleteTripPoll(tripId: string, pollId: string) {
        updateTrip(tripId, (trip) => ({ ...trip, polls: trip.polls.filter((p) => p.id !== pollId) }));
      },

      /* ---------- Expenses ---------- */
      addTripExpense(tripId: string, expense: Omit<TripExpense, "id" | "createdAt">) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          tripExpenses: [{ ...expense, id: makeId("exp"), createdAt: new Date().toISOString() }, ...trip.tripExpenses],
        }));
      },
      editTripExpense(tripId: string, id: string, expense: Omit<TripExpense, "id" | "createdAt">) {
        updateTrip(tripId, trip => ({
          ...trip, tripExpenses: trip.tripExpenses.map(old => old.id === id
            ? { ...expense, id, createdAt: old.createdAt } : old),
        }));
      },
      deleteTripExpense(tripId: string, expenseId: string) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          tripExpenses: trip.tripExpenses.filter((e) => e.id !== expenseId),
        }));
      },

      /* ---------- Media ---------- */
      addTripMedia(tripId: string, media: Omit<TripMedia, "id" | "createdAt">) {
        updateTrip(tripId, (trip) => ({
          ...trip,
          media: [{ ...media, id: makeId("md"), createdAt: new Date().toISOString() }, ...trip.media],
        }));
      },
      deleteTripMedia(tripId: string, mediaId: string) {
        updateTrip(tripId, (trip) => ({ ...trip, media: trip.media.filter((m) => m.id !== mediaId) }));
      },

      /* ---------- Legacy global (kept for compatibility) ---------- */
      addItineraryItem(item: Omit<ItineraryItem, "id">) {
        setState((prev) => ({ ...prev, itineraryItems: [{ ...item, id: makeId("it") }, ...prev.itineraryItems] }));
      },
      addPoll(title: string, options: string[]) {
        const id = makeId("po");
        const opts: Poll["options"] = options.filter(Boolean).map((label, index) => ({ id: `${id}-${index}`, label, votes: 0 }));
        setState((prev) => ({ ...prev, polls: [{ id, title, options: opts }, ...prev.polls] }));
      },
      vote(pollId: string, optionId: string) {
        setState((prev) => ({
          ...prev,
          polls: prev.polls.map((poll) =>
            poll.id === pollId
              ? { ...poll, options: poll.options.map((opt) => (opt.id === optionId ? { ...opt, votes: opt.votes + 1 } : opt)) }
              : poll
          ),
        }));
      },
      addExpense(expense: Omit<Expense, "id">) {
        setState((prev) => ({ ...prev, expenses: [{ ...expense, id: makeId("ex") }, ...prev.expenses] }));
      },
      addLiveActivity(title: string) {
        setState((prev) => ({
          ...prev,
          liveActivities: [{ id: makeId("la"), title, status: "upcoming" }, ...prev.liveActivities],
        }));
      },
      updateLiveActivityStatus(id: string, status: LiveActivity["status"]) {
        setState((prev) => ({
          ...prev,
          liveActivities: prev.liveActivities.map((a) => (a.id === id ? { ...a, status } : a)),
        }));
      },
      addMediaItem(item: Omit<MediaItem, "id">) {
        setState((prev) => ({ ...prev, mediaItems: [{ ...item, id: makeId("md") }, ...prev.mediaItems] }));
      },
      toggleQualityCheck(id: string) {
        setState((prev) => ({
          ...prev,
          qualityChecks: prev.qualityChecks.map((c) => (c.id === id ? { ...c, done: !c.done } : c)),
        }));
      },
      refreshLocalSync() {
        setState((prev) => ({ ...prev, diagnostics: { ...prev.diagnostics, lastLocalSync: new Date().toLocaleTimeString() } }));
      },
      // Marks the notification feed as seen (clears the unread badge).
      markNotificationsSeen() {
        setState((prev) => ({ ...prev, notificationsSeenAt: new Date().toISOString() }));
      },

      /* ---------- Sync engine callbacks ---------- */
      // Clears mutations the backend acknowledged and records the sync time.
      markSynced(mutationIds: string[], serverTime?: string) {
        setState((prev) => ({
          ...prev,
          outbox: prev.outbox.filter((m) => !mutationIds.includes(m.id)),
          lastSyncedAt: serverTime ?? new Date().toISOString(),
        }));
      },
      // A pull may race a local edit or delete. Pending IDs always win until acknowledged.
      applyPulledTrips(changes: PullChangesResponse, account?: Omit<AccountSession, "token">) {
        setState(prev => reconcile(prev, changes, account));
      },
      // Records remote URLs for media files after they upload to storage.
      applyMediaUploads(results: { tripId: string; mediaId: string; remoteUrl: string }[]) {
        if (results.length === 0) return;
        setState((prev) => ({
          ...prev,
          trips: prev.trips.map((trip) => {
            const forTrip = results.filter((r) => r.tripId === trip.id);
            if (forTrip.length === 0) return trip;
            return {
              ...trip,
              media: trip.media.map((m) => {
                const hit = forTrip.find((r) => r.mediaId === m.id);
                return hit ? { ...m, remoteUrl: hit.remoteUrl } : m;
              }),
            };
          }),
        }));
      },
    };
}
