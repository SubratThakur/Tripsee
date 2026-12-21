import type { Destination, TripActivity, RouteMode } from "@tripsee/shared";
export type { Destination, TripActivity } from "@tripsee/shared";

export type TripType =
  | "Domestic"
  | "International"
  | "Road Trip"
  | "Solo"
  | "Group"
  | "Family"
  | "Business";

export type Trip = {
  shareId?: string;
  revision?: number;
  itineraryLocked?: boolean;
  id: string;
  name: string;
  destination: string;
  destinations?: Destination[];
  visitedDestinationIds?: string[];
  routeMode?: RouteMode;
  startDate?: string;
  endDate?: string;
  totalDays?: number;
  visibility: "private" | "public";
  travelers: number;
  currency?: import("@tripsee/shared").Ledger["currency"];
  budget?: string;
  coverImage?: string;
  summary?: string;
  tripType?: TripType;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  likedBy: string[];
  comments: TripComment[];
  members: TripMember[];
  activities: TripActivity[];
  polls: TripPoll[];
  tripExpenses: TripExpense[];
  media: TripMedia[];
};

export type Role = "admin" | "traveler" | "follower";

export type TripMember = {
  id: string;
  name: string;
  role: Role;
  invitedVia?: "email" | "username" | "link";
  contact?: string;
};

export type ActivityCategory = TripActivity["category"];
export type TransportMode = NonNullable<TripActivity["transport"]>;
export type ActivityStatus = TripActivity["status"];

export type PollType = "single" | "multiple" | "yesno";

export type TripPollOption = {
  id: string;
  label: string;
  voters: string[];
};

export type TripPoll = {
  id: string;
  title: string;
  description?: string;
  type: PollType;
  options: TripPollOption[];
  createdBy: string;
  deadline?: string;
  closedAt?: string;
  decision?: number;
  decisionNote?: string;
  createdAt: string;
};

export type ExpenseCategory =
  | "Flight"
  | "Hotel"
  | "Taxi"
  | "Food"
  | "Shopping"
  | "Tickets"
  | "Fuel"
  | "Misc";

export type TripExpense = {
  id: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  paidBy: string;
  sharedWith: string[];
  splitType: "equal" | "custom";
  customSplits?: Record<string, number>;
  notes?: string;
  createdAt: string;
};

export type TripMediaType = "photo" | "video" | "note";

export type TripMedia = {
  id: string;
  day: number;
  type: TripMediaType;
  caption?: string;
  uri?: string;
  remoteUrl?: string;
  createdAt: string;
};

export type UserProfile = {
  fullName: string;
  authMode: "google" | "apple" | "phone" | "email" | "demo";
  gender?: import("@tripsee/shared").Gender;
  phone?: string;
  homeCity?: string;
  bio?: string;
};

export type AppState = {
  user?: UserProfile;
  trips: Trip[];
  itineraryItems: ItineraryItem[];
  polls: Poll[];
  expenses: Expense[];
  liveActivities: LiveActivity[];
  mediaItems: MediaItem[];
  qualityChecks: QualityCheck[];
  diagnostics: Diagnostics;
  preferences: Preferences;
  outbox: Mutation[];
  lastSyncedAt?: string;
  notificationsSeenAt?: string;
};

/**
 * A single pending change in the local write-behind queue (outbox).
 * Changes are coalesced by `dedupeKey` so repeated edits to the same
 * entity collapse into one payload before syncing.
 */
export type Mutation = {
  id: string;
  entity: MutationEntity;
  op: MutationOp;
  entityId: string;
  dedupeKey: string;
  createdAt: string;
};

export type MutationEntity = "trip" | "user" | "preferences";
export type MutationOp = "upsert" | "delete";

/** Runtime status of the sync engine (not persisted). */
export type SyncStatus = "idle" | "syncing" | "pending" | "error" | "waiting-backend";

export type Preferences = {
  pushNotifications: boolean;
  publicProfile: boolean;
  currency: "INR" | "USD" | "EUR";
};

export type TripComment = {
  id: string;
  author: string;
  message: string;
  createdAt: string;
};

export type ItineraryItem = {
  id: string;
  title: string;
  time: string;
  category: string;
  notes?: string;
};

export type PollOption = {
  id: string;
  label: string;
  votes: number;
};

export type Poll = {
  id: string;
  title: string;
  options: PollOption[];
};

export type Expense = {
  id: string;
  title: string;
  amount: number;
  paidBy: string;
};

export type LiveActivity = {
  id: string;
  title: string;
  status: "completed" | "upcoming" | "skipped";
};

export type MediaItem = {
  id: string;
  day: string;
  photos: number;
  videos: number;
};

export type QualityCheck = {
  id: string;
  label: string;
  done: boolean;
};

export type Diagnostics = {
  theme: string;
  syncMode: string;
  buildFlavor: string;
  lastLocalSync: string;
};
