import type { sharingApi } from "../api/sharing";
import type { AppState } from "./types";

type Snapshot = Awaited<ReturnType<typeof sharingApi.view>>;
export type SharedDraft = { state: AppState; revision: number; role: Snapshot["role"]; stale?: boolean; editsDiscarded?: boolean };

// Editors can have unsaved form fields before an activity reaches the outbox.
// Only replace an editing session on explicit reload, successful save or loss of edit access.
export function receivePlan(old: SharedDraft | undefined, view: Snapshot, initial: AppState, preserveDraft: boolean): SharedDraft {
  if (preserveDraft && old && old.role !== "follower" && view.role !== "follower" &&
      !old.state.trips[0].itineraryLocked && !view.locked) {
    return { ...old, role: view.role, stale: old.revision !== view.revision };
  }
  return {
    revision: view.revision, role: view.role,
    editsDiscarded: preserveDraft && view.locked && (!!old?.state.outbox.length || old?.editsDiscarded),
    state: { ...initial, outbox: [], trips: [{ ...view.trip, itineraryLocked: view.locked }] },
  };
}
