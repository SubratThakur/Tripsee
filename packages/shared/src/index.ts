import { pollBoard, pollType } from "./polls";
export * from "./polls";
import { currency, ledgerResponse, entryInput, expenseCategory, parseMoney } from "./expenses";
export * from "./expenses";
import { accessRole, accessSchema } from "./sharing";
export * from "./sharing";
import { optionalPin, routeMode } from "./geo";
export * from "./geo";
import { z } from "zod";

const id = z.string().min(1).max(128);
const text = z.string().max(4096);
const title = z.string().trim().min(1).max(200);
const name = title.max(100);
const timestamp = z.iso.datetime();
const day = z.int().min(0).max(365); // 0 is the itinerary's unscheduled list
const names = z.array(title).max(1000);

export const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(12).max(128),
});
export const genderSchema = z.enum(["Woman", "Man", "Non-binary", "Other", "Prefer not to say"]);
export type Gender = z.infer<typeof genderSchema>;
export const phoneSchema = z.string().trim().regex(/^\+?[0-9][0-9 ()-]{5,25}[0-9]$/)
  .refine(value => /^[0-9]{7,15}$/.test(value.replace(/\D/g, "")), "Enter 7–15 digits");
export const registerSchema = loginSchema.extend({ fullName: name, gender: genderSchema, phone: phoneSchema.optional() });
export const requestCodeSchema = loginSchema.pick({ email: true });
export const signupCodeSchema = z.string().regex(/^[0-9]{6}$/);
export const verifiedRegisterSchema = registerSchema.extend({ code: signupCodeSchema });
export const passwordResetSchema = loginSchema.extend({ code: signupCodeSchema });
export const appleLoginSchema = z.strictObject({
  code: z.string().min(1).max(4096),
  fullName: name.optional(),
});
export const deleteAccountSchema = z.strictObject({ appleCode: appleLoginSchema.shape.code.optional() });
export const googleLoginSchema = z.strictObject({ idToken: z.string().min(1).max(8192) });
export const profileSchema = z.strictObject({
  fullName: name, authMode: z.enum(["email", "google", "apple"]), gender: genderSchema.optional(),
  phone: text.optional(), homeCity: text.optional(), bio: text.optional(),
});
export const preferencesSchema = z.strictObject({
  pushNotifications: z.boolean(), publicProfile: z.boolean(),
  currency,
});

const destinationSchema = z.strictObject({
  id: id.trim().min(1), name: title, ...optionalPin, location: text.optional(),
}).refine(stop => (stop.lat == null) === (stop.lng == null), "Both coordinates are required");
export type Destination = z.infer<typeof destinationSchema>;

/** Legacy snapshots resolve to one stable stop. A comma can be part of a place name. */
export function destinationsFor(trip: { destination: string; destinations?: Destination[] }): Destination[] {
  return trip.destinations?.length ? trip.destinations : [{ id: "primary", name: trip.destination }];
}

export function itineraryLength(trip: Pick<Trip, "totalDays" | "activities" | "media">): number {
  return Math.max(1, trip.totalDays ?? 1, ...trip.activities.map(a => a.day), ...trip.media.map(m => m.day));
}

export const clockTime = /^([01]\d|2[0-3]):[0-5]\d$/;

export const activitySchema = z.strictObject({
  destinationId: id.optional().describe("Stable destination ID within this trip. Omit for an unassigned activity."),
  confirmation: z.enum(["tentative", "confirmed"]).optional(),
  durationMinutes: z.int().min(1).max(1440).optional(),
  travelMinutes: z.int().min(0).max(1440).optional().describe("Manual estimate from the preceding stop in minutes"),
  id, day: day.describe("Day 1 is the start date. Day 0 holds unscheduled ideas."), title,
  category: z.enum(["Flight","Train","Hotel","Restaurant","Activity","Shopping","Beach","Museum","Hiking","Custom"]),
  startTime: text.optional(), endTime: text.optional(), location: text.optional(),
  ...optionalPin,
  notes: text.optional(), transport: z.enum(["None","Flight","Road","Walking","Train","Ferry","Boat"]).optional(),
  status: z.enum(["planned","completed","skipped"]), details: z.record(id, text).optional(),
}).superRefine((item, ctx) => {
  if ((item.lat == null) !== (item.lng == null)) {
    ctx.addIssue({ code: "custom", path: ["lat"], message: "Both coordinates are required" });
  }
  // The original editor allowed free-form time text and did not send confirmation.
  if (item.confirmation !== undefined) {
    for (const key of ["startTime", "endTime"] as const) {
      if (item[key] !== undefined && !clockTime.test(item[key])) {
        ctx.addIssue({ code: "custom", path: [key], message: "Use 24-hour HH:mm" });
      }
    }
  }
});
export type TripActivity = z.infer<typeof activitySchema>;

const poll = z.strictObject({
  id, title, description: text.optional(), type: pollType,
  options: z.array(z.strictObject({ id, label: title, voters: names })).max(100),
  createdBy: title, deadline: text.optional(), createdAt: timestamp,
  closedAt: timestamp.optional(), decision: z.int().nonnegative().optional(),
  decisionNote: z.string().max(1000).optional(),
}).refine(p => (p.decision === undefined && !p.decisionNote) ||
  (!!p.closedAt && (p.decision === undefined || p.decision < p.options.length)), "Invalid poll decision");
const expense = z.strictObject({
  id, title, amount: z.number().positive(), paidBy: title, sharedWith: names,
  category: expenseCategory,
  splitType: z.enum(["equal","custom"]), customSplits: z.record(title, z.number().nonnegative()).optional(),
  notes: text.optional(), createdAt: timestamp,
});
const visits = z.array(id).max(30)
  .refine(ids => new Set(ids).size === ids.length, "Duplicate destination visit")
  .describe("Visited destination IDs. Send an empty array to clear visits.");
export const tripSchema = z.strictObject({
  visitedDestinationIds: visits.optional(),
  routeMode: routeMode.optional().describe("Preferred map preview mode"),
  destinations: z.array(destinationSchema).min(1).max(30).optional()
    .describe("Ordered stops with unique IDs. The first name must equal destination."),
  id, name: title, destination: title, startDate: z.iso.date().optional(), endDate: z.iso.date().optional(),
  totalDays: day.min(1).optional(), visibility: z.enum(["private","public"]),
  travelers: z.int().min(1).max(1000), currency: currency.optional(), budget: text.optional(), coverImage: text.optional(),
  summary: text.optional(), tripType: z.enum(["Domestic","International","Road Trip","Solo","Group","Family","Business"]).optional(),
  createdBy: title, createdAt: timestamp, updatedAt: timestamp.optional(), likedBy: names,
  comments: z.array(z.strictObject({ id, author: title, message: text, createdAt: timestamp })),
  members: z.array(z.strictObject({
    id, name: title, role: z.enum(["admin","traveler","follower"]),
    invitedVia: z.enum(["email","username","link"]).optional(), contact: text.optional(),
  })).max(1000),
  activities: z.array(activitySchema).max(2000).describe("Array order within each day is the manual itinerary sequence"), polls: z.array(poll), tripExpenses: z.array(expense),
  media: z.array(z.strictObject({
    id, day, type: z.enum(["photo","video","note"]), caption: text.optional(),
    uri: text.optional(), remoteUrl: text.optional(), createdAt: timestamp,
  })),
}).superRefine((trip, ctx) => {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: "custom", path, message });
  const stops = destinationsFor(trip);
  const stopIds = new Set(stops.map(stop => stop.id));
  if (stopIds.size !== stops.length) issue(["destinations"], "Duplicate destination ID");
  if (stops[0].name !== trip.destination) issue(["destination"], "Expected the first destination");
  trip.visitedDestinationIds?.forEach((stop, index) => {
    if (!stopIds.has(stop)) issue(["visitedDestinationIds", index], "Unknown destination");
  });
  let lastDay = trip.totalDays;
  if (trip.startDate && trip.endDate) {
    const span = (Date.parse(trip.endDate) - Date.parse(trip.startDate)) / 86400000 + 1;
    if (trip.destinations) lastDay ??= span;
    if (span < 1 || (trip.destinations && trip.totalDays && span !== trip.totalDays)) {
      issue(["endDate"], "Dates must match the inclusive duration");
    }
  }
  const activityIds = new Set<string>();
  trip.activities.forEach((activity, index) => {
    const path = ["activities", index];
    if (activityIds.has(activity.id)) issue([...path, "id"], "Duplicate activity ID");
    activityIds.add(activity.id);
    if (activity.destinationId !== undefined && !stopIds.has(activity.destinationId)) {
      issue([...path, "destinationId"], "Unknown destination");
    }
    if (lastDay && activity.day > lastDay) issue([...path, "day"], "Day exceeds trip length");
  });
});

const revision = z.int().positive().max(2147483647);
export const sharedView = z.object({ role: accessRole, revision, locked: z.boolean().default(false), trip: tripSchema });
export const itineraryLockInput = z.strictObject({ locked: z.boolean() });
export const offlineTrip = z.object({
  shareId: z.uuid(), role: z.enum(["owner", "admin", "traveler"]), trip: tripSchema,
  members: accessSchema.shape.members, ledger: ledgerResponse, board: pollBoard,
});
export const offlineSnapshot = z.object({
  userId: z.uuid(), savedAt: timestamp, expiresAt: timestamp, trips: z.array(offlineTrip),
});
export type OfflineSnapshot = z.infer<typeof offlineSnapshot>;
export type OfflineTrip = z.infer<typeof offlineTrip>;

export const itineraryInput = z.strictObject({
  visitedDestinationIds: visits.optional(),
  revision, activities: z.array(activitySchema).max(2000), totalDays: day.min(1).optional(),
  routeMode: routeMode.optional(),
});

// Existing owner snapshots use decimal amounts and planner names. Validate new
// writes separately so a legacy entry can still be pulled and corrected.
export function plannerKey(name: string) {
  // A planner label like "constructor" must be safe as an object key in the form.
  return ":" + name;
}

export function parsePrivateExpense(item: z.infer<typeof expense>) {
  return entryInput.safeParse({
    kind: "expense", title: item.title, amountMinor: parseMoney(String(item.amount)),
    category: item.category, paidBy: plannerKey(item.paidBy), sharedWith: item.sharedWith.map(plannerKey),
    splitType: item.splitType, notes: item.notes,
    customSplits: item.customSplits && Object.fromEntries(Object.entries(item.customSplits)
      .map(([name, value]) => [plannerKey(name), parseMoney(String(value))])),
  });
}

function validPrivateExpenses(trip: Trip) {
  return new Set(trip.tripExpenses.map(e => e.id)).size === trip.tripExpenses.length &&
    trip.tripExpenses.every(item => parsePrivateExpense(item).success);
}

const base = {
  id, entityId: id, op: z.literal("upsert"),
  updatedAt: timestamp.refine(value => Date.parse(value) <= Date.now() + 300000, "Future edit"),
};
const item = z.union([
  z.strictObject({ ...base, entity: z.literal("trip"), data: tripSchema, baseRevision: revision.optional() })
    .refine(m => m.data.id === m.entityId && validPrivateExpenses(m.data) && (!m.data.updatedAt || m.data.updatedAt === m.updatedAt)),
  z.strictObject({ ...base, entity: z.literal("trip"), op: z.literal("delete") }),
  z.strictObject({ ...base, entity: z.literal("user"), entityId: z.literal("me"), data: profileSchema }),
  z.strictObject({ ...base, entity: z.literal("preferences"), entityId: z.literal("me"), data: preferencesSchema }),
]);
export const batchSchema = z.strictObject({ items: z.array(item).min(1).max(40) })
  .refine(({ items }) => new Set(items.map(m => m.id)).size === items.length &&
    new Set(items.map(m => m.entity + ":" + m.entityId)).size === items.length, "Duplicate mutation");

export type Batch = z.infer<typeof batchSchema>;
export type SyncItem = Batch["items"][number];
export type UserProfile = z.infer<typeof profileSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
export type Trip = z.infer<typeof tripSchema>;

export const account = z.object({ userId: z.uuid(), user: profileSchema, preferences: preferencesSchema });
export const session = account.extend({ token: z.string() });
const strings = z.array(z.string());
export const changes = z.object({ revisions: z.array(z.object({ id, shareId: z.uuid(), revision, itineraryLocked: z.boolean().optional() })).optional(), trips: z.array(tripSchema), deletedTripIds: strings, serverTime: z.iso.datetime() });
export const receipt = z.object({
  accepted: strings, rejected: z.array(z.object({ id: z.string(), reason: z.literal("stale") })),
  serverTime: z.iso.datetime(),
});

const count = z.int().nonnegative();
const progressCounts = z.object({ visited: count, total: count, percent: count.max(100) });
export const progressResponse = z.object({
  revision,
  activities: progressCounts.extend({ pending: count, skipped: count }),
  destinations: progressCounts,
});

function progressCountsFor(visited: number, total: number) {
  return { visited, total, percent: total ? Math.round(100 * visited / total) : 0 };
}

/** Only scheduled stops count. Skipped stops stay in the plan but never count as visits. */
export function activityProgress(activities: readonly TripActivity[]) {
  let pending = 0, visited = 0, skipped = 0;
  for (const activity of activities) {
    if (!activity.day) continue;
    if (activity.status === "completed") visited++;
    else if (activity.status === "skipped") skipped++;
    else pending++;
  }
  return { ...progressCountsFor(visited, visited + pending + skipped), pending, skipped };
}

export function tripProgress(trip: Pick<Trip, "destination" | "destinations" | "visitedDestinationIds" | "activities">) {
  const stops = destinationsFor(trip);
  const visits = new Set(trip.visitedDestinationIds);
  return {
    activities: activityProgress(trip.activities),
    destinations: progressCountsFor(stops.filter(stop => visits.has(stop.id)).length, stops.length),
  };
}
