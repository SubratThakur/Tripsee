import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { UserProfile, Preferences, Trip, LedgerEntry } from "@tripsee/shared";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  googleSubject: text("google_subject").unique(),
  appleSubject: text("apple_subject").unique(),
  profile: jsonb("profile").$type<UserProfile>().notNull(),
  profileUpdatedAt: timestamp("profile_updated_at", { withTimezone: true }),
  preferences: jsonb("preferences").$type<Preferences>().notNull().default({
    pushNotifications: false,
    publicProfile: false,
    currency: "INR",
  }),
  preferencesUpdatedAt: timestamp("preferences_updated_at", { withTimezone: true }),
}, (table) => [
  check("user_login_method", sql`num_nonnulls(${table.passwordHash}, ${table.googleSubject}, ${table.appleSubject}) = 1`),
  check("email_normalized", sql`${table.email} = lower(trim(${table.email}))`),
]);

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [
  index("sessions_user_idx").on(table.userId),
  index("sessions_expiry_idx").on(table.expiresAt),
]);

export const trips = pgTable("trips", {
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  id: text("id").notNull(),
  shareId: uuid("share_id").defaultRandom().notNull().unique(),
  revision: integer("revision").notNull().default(1),
  collabRevision: integer("collab_revision").notNull().default(0),
  itineraryLocked: boolean("itinerary_locked").notNull().default(false),
  // NULL is a tombstone. Retain the version, never the deleted trip's contents.
  snapshot: jsonb("snapshot").$type<Trip>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.ownerId, table.id] }),
  check("trip_revisions_valid", sql`${table.revision} >= 1 AND ${table.collabRevision} >= 0`),
  check("trip_id_matches", sql`${table.snapshot} IS NULL OR (${table.snapshot}->>'id') IS NOT DISTINCT FROM ${table.id}`),
  // Strict JSON paths prevent PostgreSQL from flattening nested arrays.
  check("trip_activity_status_valid", sql`CASE
    WHEN ${table.snapshot}->'activities' IS NULL THEN true
    WHEN jsonb_typeof(${table.snapshot}->'activities') = 'array' THEN
      jsonb_array_length(jsonb_path_query_array(${table.snapshot},
        'strict $.activities[*] ? (@.type() == "object") ? (exists(@.status))
          ? (@.status == "planned" || @.status == "completed" || @.status == "skipped")'
      )) = jsonb_array_length(${table.snapshot}->'activities')
    ELSE false
  END`),
  check("trip_visited_ids_valid", sql`CASE
    WHEN ${table.snapshot}->'visitedDestinationIds' IS NULL THEN true
    WHEN jsonb_typeof(${table.snapshot}->'visitedDestinationIds') = 'array' THEN
      jsonb_array_length(${table.snapshot}->'visitedDestinationIds') <= 30
      AND NOT jsonb_path_exists(${table.snapshot},
        'strict $.visitedDestinationIds[*] ? (@.type() != "string" || @ like_regex "^[[:space:]]*$")')
    ELSE false
  END`),
  // Older snapshots lack destinations. Count only objects with both string fields.
  check("trip_destinations_valid", sql`CASE
    WHEN ${table.snapshot}->'destinations' IS NULL THEN true
    WHEN jsonb_typeof(${table.snapshot}->'destinations') = 'array' THEN
      jsonb_array_length(${table.snapshot}->'destinations') BETWEEN 1 AND 30
      AND (${table.snapshot} #> '{destinations,0,name}') IS NOT DISTINCT FROM (${table.snapshot}->'destination')
      AND jsonb_array_length(jsonb_path_query_array(${table.snapshot},
        '$.destinations[*] ? (@.type() == "object" && @.id.type() == "string" && @.name.type() == "string")'
      )) = jsonb_array_length(${table.snapshot}->'destinations')
    ELSE false
  END`),
  check("trip_destination_pins_valid", sql`
    jsonb_array_length(jsonb_path_query_array(${table.snapshot},
      '$.destinations[*] ? (
        (!exists(@.lat) && !exists(@.lng)) ||
        (@.lat.type() == "number" && @.lng.type() == "number" &&
          @.lat >= -90 && @.lat <= 90 && @.lng >= -180 && @.lng <= 180)
      )'
    )) = jsonb_array_length(jsonb_path_query_array(${table.snapshot}, '$.destinations[*]'))
  `),
]);

// Ownership is always derived from trips.owner_id, never assigned by invitation.
const roles = ["admin", "traveler", "follower"] as const;

export const memberships = pgTable("memberships", {
  shareId: uuid("share_id").notNull().references(() => trips.shareId, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: roles }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.shareId, table.userId] }),
  index("memberships_user_idx").on(table.userId),
  check("membership_role_valid", sql`${table.role} IN ('admin', 'traveler', 'follower')`),
]);

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  shareId: uuid("share_id").notNull().references(() => trips.shareId, { onDelete: "cascade" }),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  role: text("role", { enum: roles }).notNull(),
  recipientId: uuid("recipient_id").references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [
  index("invitations_trip_expiry_idx").on(table.shareId, table.expiresAt),
  index("invitations_creator_idx").on(table.createdBy),
  index("invitations_recipient_idx").on(table.recipientId),
  check("invitation_role_valid", sql`${table.role} IN ('admin', 'traveler', 'follower')`),
  check("invitation_token_present", sql`length(trim(${table.tokenHash})) > 0`),
]);

export const expenseLedgers = pgTable("expense_ledgers", {
  shareId: uuid("share_id").primaryKey().references(() => trips.shareId, { onDelete: "cascade" }),
  revision: integer("revision").notNull().default(1),
  currency: text("currency", { enum: ["INR", "USD", "EUR"] }).notNull().default("INR"),
  budgetMinor: bigint("budget_minor", { mode: "number" }),
  entries: jsonb("entries").$type<LedgerEntry[]>().notNull().default([]),
}, (table) => [
  check("ledger_revision_positive", sql`${table.revision} > 0`),
  check("ledger_currency_valid", sql`${table.currency} IN ('INR', 'USD', 'EUR')`),
  check("ledger_budget_valid", sql`${table.budgetMinor} BETWEEN 1 AND 99999999999`),
  check("ledger_entries_valid", sql`CASE
    WHEN jsonb_typeof(${table.entries}) = 'array' THEN
      jsonb_array_length(${table.entries}) <= 1000 AND
      jsonb_array_length(jsonb_path_query_array(${table.entries},
        'strict $[*] ? (@.type() == "object")
          ? (exists(@.kind) && exists(@.amountMinor))
          ? (@.kind == "expense" || @.kind == "repayment")
          ? (@.amountMinor.type() == "number")
          ? (@.amountMinor >= 1 && @.amountMinor <= 99999999999 && @.amountMinor == @.amountMinor.floor())'
      )) = jsonb_array_length(${table.entries})
    ELSE false
  END`),
]);

export const groupPolls = pgTable("group_polls", {
  id: uuid("id").primaryKey().defaultRandom(),
  shareId: uuid("share_id").notNull().references(() => trips.shareId, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  title: text("title").notNull(),
  description: text("description"),
  type: text("type", { enum: ["single", "multiple", "yesno"] }).notNull(),
  options: text("options").array().notNull(),
  deadline: timestamp("deadline", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  decision: integer("decision"),
  decisionNote: text("decision_note"),
}, (table) => [
  index("polls_trip_created_idx").on(table.shareId, table.createdAt),
  index("polls_creator_idx").on(table.createdBy),
  check("poll_type_valid", sql`${table.type} IN ('single', 'multiple', 'yesno')`),
  check("poll_options_valid", sql`CASE WHEN array_ndims(${table.options}) = 1 THEN
    cardinality(${table.options}) BETWEEN 2 AND 12
    AND array_position(${table.options}, NULL) IS NULL
    AND (${table.type} <> 'yesno' OR ${table.options} = ARRAY['Yes', 'No'])
    ELSE false END`),
  check("poll_decision_valid", sql`${table.decision} IS NULL OR (
    ${table.closedAt} IS NOT NULL AND ${table.decision} >= 0
    AND ${table.decision} < cardinality(${table.options})
  )`),
]);

export const pollBallots = pgTable("poll_ballots", {
  pollId: uuid("poll_id").notNull().references(() => groupPolls.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  choices: integer("choices").array().notNull(),
}, (table) => [
  primaryKey({ columns: [table.pollId, table.userId] }),
  index("ballots_user_idx").on(table.userId),
  // The service checks the narrower limits imposed by each poll's options and type.
  check("ballot_choices_valid", sql`CASE WHEN array_ndims(${table.choices}) = 1 THEN
    cardinality(${table.choices}) BETWEEN 1 AND 12
    AND array_position(${table.choices}, NULL) IS NULL
    AND 0 <= ALL(${table.choices}) AND 11 >= ALL(${table.choices})
    ELSE false END`),
]);

// Pending verification is deliberately separate from users and sessions.
const codeFields = () => ({
  email: text("email").primaryKey(),
  digest: text("digest").notNull(),
  attempts: integer("attempts").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  sends: integer("sends").notNull().default(1),
});
export const signupCodes = pgTable("signup_codes", codeFields(), table => [index("signup_window_idx").on(table.windowStart)]);
export const passwordResetCodes = pgTable("password_reset_codes", codeFields(), table => [index("password_reset_codes_window_start_idx").on(table.windowStart)]);
