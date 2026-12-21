import type { AccountSession, PullChangesResponse } from "../api/tripsApi";
import type { AppState, Role, Trip } from "./types";

export function normalizeTrip(trip: Trip): Trip {
  const members =
    trip.members && trip.members.length > 0
      ? trip.members
      : [{ id: "owner", name: trip.createdBy, role: "admin" as Role }];
  return {
    ...trip,
    likedBy: trip.likedBy ?? [],
    comments: trip.comments ?? [],
    members,
    activities: trip.activities ?? [],
    polls: trip.polls ?? [],
    tripExpenses: trip.tripExpenses ?? [],
    media: trip.media ?? [],
  };
}

export function mergeAccount(state: AppState, account: Omit<AccountSession, "token">): AppState {
  return {
    ...state,
    user: state.outbox.some(m => m.entity === "user") ? state.user : account.user,
    preferences: state.outbox.some(m => m.entity === "preferences") ? state.preferences : account.preferences,
  };
}

// The server snapshot is authoritative except for changes queued during the request.
export function reconcile(
  prev: AppState,
  changes: PullChangesResponse,
  account?: Omit<AccountSession, "token">,
): AppState {
  const pending = new Set(prev.outbox.filter(m => m.entity === "trip").map(m => m.entityId));
  const byId = new Map(prev.trips.map(t => [t.id, t]));
  for (const id of changes.deletedTripIds) {
    if (!pending.has(id)) byId.delete(id);
  }
  const versions = new Map(changes.revisions?.map(meta => [meta.id, meta]));
  for (const remote of changes.trips) {
    if (!pending.has(remote.id)) byId.set(remote.id, normalizeTrip({ ...remote, ...versions.get(remote.id) }));
  }
  return {
    ...(account ? mergeAccount(prev, account) : prev),
    trips: Array.from(byId.values()),
    lastSyncedAt: changes.serverTime,
  };
}
