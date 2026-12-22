import { account, session, changes, receipt } from "@tripsee/shared";
import { Preferences, Trip, UserProfile } from "../state/types";
import { apiFetch } from "./client";

/** A single mutation as sent to the backend sync endpoint. */
export type SyncItem = {
  id: string;
  entity: "trip" | "user" | "preferences";
  op: "upsert" | "delete";
  entityId: string;
  updatedAt: string;
  baseRevision?: number;
  data?: unknown;
};

export type PushMutationsResponse = {
  accepted: string[];
  rejected: { id: string; reason: string }[];
  serverTime: string;
};

export type PullChangesResponse = {
  trips: Trip[];
  revisions?: { id: string; revision: number; shareId: string; itineraryLocked?: boolean }[];
  deletedTripIds: string[];
  serverTime: string;
};

export type FeedResponse = {
  trips: Trip[];
  nextCursor?: string;
};

export type LoginResponse = {
  token: string;
  user: UserProfile;
};

export type AccountSession = LoginResponse & {
  userId: string;
  preferences: Preferences;
};

export type UploadMediaResponse = {
  mediaId: string;
  remoteUrl: string;
};

/**
 * Complete backend contract for TripSee. Every function builds a real,
 * typed request; nothing is stubbed at this layer. Whether the request
 * is actually sent is decided by `API_CONFIG.enabled` inside `apiFetch`.
 */
export const tripsApi = {
  /* ---------- Auth ---------- */
  google: (idToken: string) =>
    apiFetch<unknown>("/auth/google", { method: "POST", body: { idToken } }).then(value => session.parse(value)),
  apple: (body: { code: string; fullName?: string }) =>
    apiFetch<unknown>("/auth/apple", { method: "POST", body }).then(value => session.parse(value)),
  requestRecoveryCode: (email: string) =>
    apiFetch<void>("/auth/password/reset/code", { method: "POST", body: { email } }),
  resetPassword: (email: string, password: string, code: string) =>
    apiFetch<void>("/auth/password/reset", { method: "POST", body: { email, password, code } }),
  deleteAccount: (appleCode?: string) =>
    apiFetch<void>("/me", { method: "DELETE", body: { appleCode } }),
  requestSignupCode: (email: string) =>
    apiFetch<void>("/auth/register/code", { method: "POST", body: { email } }),
  register: (email: string, password: string, fullName: string, gender: import("@tripsee/shared").Gender, code: string, phone?: string) =>
    apiFetch<unknown>("/auth/register", { method: "POST", body: { email, password, fullName, gender, phone, code } }).then(value => session.parse(value)),
  login: (email: string, password: string) =>
    apiFetch<unknown>("/auth/login", { method: "POST", body: { email, password } }).then(value => session.parse(value)),
  me: () => apiFetch<unknown>("/me").then(value => account.parse(value)),
  logout: () => apiFetch<void>("/auth/logout", { method: "POST" }),
  // Future providers and feed methods are not connected to the owner MVP.
  loginWithGoogle: (idToken: string) =>
    apiFetch<LoginResponse>("/auth/google", { method: "POST", body: { idToken } }),
  loginWithPhone: (phone: string, otp: string) =>
    apiFetch<LoginResponse>("/auth/phone/verify", { method: "POST", body: { phone, otp } }),
  updateProfile: (user: UserProfile) => apiFetch<UserProfile>("/me", { method: "PUT", body: user }),
  updatePreferences: (preferences: Preferences) =>
    apiFetch<Preferences>("/me/preferences", { method: "PUT", body: preferences }),

  /* ---------- Feed (remote-first) ---------- */
  fetchFeed: (params?: { query?: string; cursor?: string }) =>
    apiFetch<FeedResponse>("/feed", { method: "GET", query: { q: params?.query, cursor: params?.cursor } }),
  fetchTrip: (tripId: string) => apiFetch<Trip>(`/trips/${tripId}`),

  /* ---------- Write-behind sync ---------- */
  pushMutations: (items: SyncItem[]) =>
    apiFetch<unknown>("/sync/mutations", { method: "POST", body: { items } }).then(value => receipt.parse(value)),
  pullChanges: (since?: string) =>
    apiFetch<unknown>("/sync/changes", { method: "GET", query: { since } }).then(value => changes.parse(value)),

  /* ---------- Media (files go to object storage, not local DB) ---------- */
  uploadMedia: (tripId: string, form: FormData) =>
    apiFetch<UploadMediaResponse>(`/trips/${tripId}/media`, { method: "POST", body: form, multipart: true }),
};
