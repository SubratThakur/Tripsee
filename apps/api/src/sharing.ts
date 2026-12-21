import { AccessError } from "./accessError.js";
import { groupDecisions } from "./polls.js";
import { readOrChangeLedger } from "./expenses.js";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { pollChange, expenseMutation, acceptInput, inviteInput, roleInput, itineraryInput, itineraryLockInput, itineraryLength, tripProgress, tripSchema, type OfflineTrip, type Trip } from "@tripsee/shared";
import type { Db } from "./db.js";
import { invitations, memberships, trips, users } from "./schema.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type MemberRole = typeof memberships.$inferSelect.role;
type Role = MemberRole | "owner";
type TripKey = { shareId: string; ownerId: string; currency?: Trip["currency"] };

const uuid = z.uuid().toLowerCase();
const shareParams = z.object({ shareId: uuid });
const memberParams = shareParams.extend({ userId: uuid });
const idParams = z.object({ id: uuid });
const actor = (req: FastifyRequest) => req.session!.account.userId;
const quota = { config: { rateLimit: {
  max: 30, timeWindow: "1 minute", hook: "preHandler" as const, keyGenerator: actor,
} } };
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const name = sql<string>`${users.profile}->>'fullName'`;
const tripName = sql<string>`${trips.snapshot}->>'name'`;

const forbidden = () => new AccessError(403, "FORBIDDEN", "You cannot perform this action.");
const unavailable = () => new AccessError(404, "NOT_FOUND", "Trip or invitation unavailable.");
const alreadyJoined = () => new AccessError(409, "ALREADY_JOINED", "Already a trip member.");

async function respond(db: Db, reply: FastifyReply, status: number, run: (tx: Tx) => Promise<unknown>) {
  try {
    const result = await db.transaction(run);
    return reply.code(status).send(result);
  } catch (error) {
    if (!(error instanceof AccessError)) throw error;
    return reply.code(error.status).send({ error: { code: error.code, message: error.message } });
  }
}

// Serialize all permission checks and changes against the same live trip, including sync deletion.
async function lockTrip(tx: Tx, shareId: string, mode: "share" | "update" = "update"): Promise<TripKey> {
  const [trip] = await tx.select({ shareId: trips.shareId, ownerId: trips.ownerId,
    currency: sql<Trip["currency"]>`${trips.snapshot}->>'currency'` }).from(trips)
    .where(and(eq(trips.shareId, shareId), isNotNull(trips.snapshot))).for(mode);
  if (!trip) throw unavailable();
  return trip;
}

const memberKey = (shareId: string, userId: string) =>
  and(eq(memberships.shareId, shareId), eq(memberships.userId, userId));

async function roleFor(tx: Tx, trip: TripKey, userId: string): Promise<Role | undefined> {
  if (userId === trip.ownerId) return "owner";
  const [row] = await tx.select({ role: memberships.role }).from(memberships)
    .where(memberKey(trip.shareId, userId));
  return row?.role;
}

function canManage(actorRole: Role | undefined, target: Role) {
  return target !== "owner" && (actorRole === "owner" || (actorRole === "admin" && target !== "admin"));
}

async function access(tx: Tx, trip: TripKey, userId: string) {
  const role = await roleFor(tx, trip, userId);
  if (!role) throw forbidden();
  const members = await roster(tx, trip);
  const pending = role === "owner" || role === "admin"
    ? await tx.select({
        id: invitations.id, role: invitations.role, recipient: name, expiresAt: invitations.expiresAt,
      }).from(invitations).leftJoin(users, eq(users.id, invitations.recipientId)).where(and(
        eq(invitations.shareId, trip.shareId), gt(invitations.expiresAt, new Date()),
        role === "admin" ? ne(invitations.role, "admin") : undefined,
      )).orderBy(invitations.expiresAt)
    : [];
  return { role, members, invitations: pending };
}

async function roster(tx: Tx, trip: TripKey) {
  const [owner] = await tx.select({ userId: users.id, name }).from(users).where(eq(users.id, trip.ownerId));
  const others = await tx.select({ userId: users.id, name, role: memberships.role })
    .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.shareId, trip.shareId)).orderBy(users.id);
  return [{ ...owner, role: "owner" as const }, ...others];
}

async function invite(tx: Tx, trip: TripKey, createdBy: string, input: z.infer<typeof inviteInput>) {
  if (!canManage(await roleFor(tx, trip, createdBy), input.role)) throw forbidden();
  let recipientId: string | null = null;
  if (input.email) {
    const [recipient] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email.toLowerCase()));
    if (!recipient) throw new AccessError(404, "NO_RECIPIENT", "No TripSee account for that email.");
    recipientId = recipient.id;
    if (await roleFor(tx, trip, recipientId)) throw alreadyJoined();
    const [pending] = await tx.select({ id: invitations.id }).from(invitations).where(and(
      eq(invitations.shareId, trip.shareId), eq(invitations.recipientId, recipientId),
      gt(invitations.expiresAt, new Date()),
    )).limit(1);
    if (pending) throw new AccessError(409, "INVITED", "An invitation is already pending.");
  }
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 86400000);
  const [created] = await tx.insert(invitations).values({
    shareId: trip.shareId, createdBy, role: input.role, recipientId, expiresAt, tokenHash: hash(token),
  }).returning({ id: invitations.id });
  return { id: created.id, token, expiresAt };
}

// The initial lookup only discovers which trip to lock. Recheck after waiting for any
// concurrent acceptance, revocation, deletion or administrator demotion to commit.
async function pendingInvite(tx: Tx, match: SQL) {
  const [key] = await tx.select({ shareId: invitations.shareId }).from(invitations).where(match);
  if (!key) throw unavailable();
  const trip = await lockTrip(tx, key.shareId);
  const [invitation] = await tx.select().from(invitations).where(and(
    match, eq(invitations.shareId, trip.shareId), gt(invitations.expiresAt, new Date()),
  ));
  if (!invitation) throw unavailable();
  return { trip, invitation };
}

async function accept(tx: Tx, userId: string, input: z.infer<typeof acceptInput>) {
  const match = "token" in input ? eq(invitations.tokenHash, hash(input.token))
    : and(eq(invitations.id, input.id), eq(invitations.recipientId, userId))!;
  const { trip, invitation } = await pendingInvite(tx, match);
  if (invitation.recipientId && invitation.recipientId !== userId) throw forbidden();
  if (!canManage(await roleFor(tx, trip, invitation.createdBy), invitation.role)) throw unavailable();
  if (await roleFor(tx, trip, userId)) throw alreadyJoined();
  const { shareId } = trip;
  await tx.insert(memberships).values({ shareId, userId, role: invitation.role });
  await tx.delete(invitations).where(and(eq(invitations.shareId, shareId),
    or(eq(invitations.id, invitation.id), eq(invitations.recipientId, userId))));
  return { shareId };
}

async function changeMember(tx: Tx, req: FastifyRequest, next?: MemberRole) {
  const { shareId, userId } = memberParams.parse(req.params);
  const trip = await lockTrip(tx, shareId);
  const current = await roleFor(tx, trip, userId);
  if (!current || current === "owner") throw forbidden();
  if (userId === actor(req)) {
    if (next) throw forbidden();
  } else {
    const role = await roleFor(tx, trip, actor(req));
    if (!canManage(role, current) || (next && !canManage(role, next))) throw forbidden();
  }
  if (next) await tx.update(memberships).set({ role: next }).where(memberKey(shareId, userId));
  else await tx.delete(memberships).where(memberKey(shareId, userId));
  if (!next || (current === "admin" && next !== "admin")) {
    await tx.delete(invitations).where(and(eq(invitations.shareId, shareId),
      or(eq(invitations.createdBy, userId), eq(invitations.recipientId, userId))));
  }
}

export function sharingRoutes(app: FastifyInstance, db: Db) {
  const base = "/v1/sharing";
  app.get("/v1/offline/trips", quota, async req => {
    const { date } = z.strictObject({ date: z.iso.date() }).parse(req.query);
    const userId = actor(req);
    // Use the phone's calendar day. Membership, plans, expenses and ballots
    // must all come from the same database snapshot, even during a role change.
    return db.transaction(async tx => {
      const columns = { shareId: trips.shareId, ownerId: trips.ownerId, snapshot: trips.snapshot };
      const live = sql`${trips.snapshot}->>'startDate' <= ${date} AND ${trips.snapshot}->>'endDate' >= ${date}`;
      const owned = await tx.select(columns).from(trips).where(and(eq(trips.ownerId, userId), live));
      const joined = await tx.select({ ...columns, role: memberships.role }).from(memberships)
        .innerJoin(trips, eq(trips.shareId, memberships.shareId))
        .where(and(eq(memberships.userId, userId), ne(memberships.role, "follower"), live));
      const saved: OfflineTrip[] = [];
      for (const row of [...owned.map(row => ({ ...row, role: "owner" as const })), ...joined]) {
        const { shareId, snapshot, role } = row;
        if (!snapshot || role === "follower") continue;
        const members = await roster(tx, row);
        const ledger = await readOrChangeLedger(tx, { ...row, currency: snapshot.currency }, userId, role);
        const board = await groupDecisions(tx, shareId, { userId, role });
        saved.push({ shareId, role, trip: role === "owner" ? snapshot : project(shareId, snapshot),
          members, ledger, board });
      }
      return { userId, savedAt: new Date().toISOString(), expiresAt: req.session!.expiresAt.toISOString(), trips: saved };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  });

  app.get(base + "/:shareId/progress", quota, async (req, reply) => {
    const { shareId } = shareParams.parse(req.params);
    const userId = actor(req);
    const [row] = await db.select({ snapshot: trips.snapshot, revision: trips.revision, ownerId: trips.ownerId,
      role: memberships.role }).from(trips)
      .leftJoin(memberships, and(eq(memberships.shareId, trips.shareId), eq(memberships.userId, userId)))
      .where(eq(trips.shareId, shareId));
    if (!row?.snapshot || (row.ownerId !== userId && !row.role)) {
      const error = row?.snapshot ? forbidden() : unavailable();
      return reply.code(error.status).send({ error: { code: error.code, message: error.message } });
    }
    return { revision: row.revision, ...tripProgress(row.snapshot) };
  });
  app.route({
    method: ["GET", "POST"], url: base + "/:shareId/polls", ...quota,
    handler: (req, reply) => respond(db, reply, 200, async tx => {
      const { shareId } = shareParams.parse(req.params);
      const change = req.method === "POST" ? pollChange.parse(req.body) : undefined;
      // Independent ballots can overlap. Closure, deletion and membership changes still
      // take the exclusive trip lock, so a late vote cannot slip past a decision.
      const trip = await lockTrip(tx, shareId, !change || change.op === "vote" ? "share" : "update");
      const userId = actor(req);
      const role = await roleFor(tx, trip, userId);
      if (!role) throw forbidden();
      return groupDecisions(tx, shareId, { userId, role }, change);
    }),
  });
  app.route({
    method: ["GET", "POST"], url: base + "/:shareId/expenses", ...quota,
    handler: (req, reply) => respond(db, reply, 200, async tx => {
      const { shareId } = shareParams.parse(req.params);
      const trip = await lockTrip(tx, shareId);
      const role = await roleFor(tx, trip, actor(req));
      if (!role || role === "follower") throw forbidden();
      const mutation = req.method === "POST" ? expenseMutation.parse(req.body) : undefined;
      return readOrChangeLedger(tx, trip, actor(req), role, mutation);
    }),
  });
  const itineraryPath = base + "/:shareId/itinerary";
  app.get(itineraryPath, quota, (req, reply) => respond(db, reply, 200, tx => itinerary(tx, req)));
  app.put(itineraryPath, quota, (req, reply) => respond(db, reply, 200, tx =>
    itinerary(tx, req, itineraryInput.parse(req.body))));
  app.put(base + "/:shareId/itinerary-lock", quota, (req, reply) => respond(db, reply, 200, tx =>
    itinerary(tx, req, itineraryLockInput.parse(req.body))));
  app.get(base + "/inbox", quota, async req => {
    const userId = actor(req);
    const joined = await db.select({ shareId: trips.shareId, name: tripName, role: memberships.role })
      .from(memberships).innerJoin(trips, eq(trips.shareId, memberships.shareId))
      .where(and(eq(memberships.userId, userId), isNotNull(trips.snapshot))).orderBy(trips.shareId);
    const pending = await db.select({
      id: invitations.id, name: tripName, role: invitations.role, expiresAt: invitations.expiresAt,
    }).from(invitations).innerJoin(trips, eq(trips.shareId, invitations.shareId))
      .where(and(eq(invitations.recipientId, userId), isNotNull(trips.snapshot),
        gt(invitations.expiresAt, new Date()))).orderBy(invitations.expiresAt);
    return { trips: joined, invitations: pending };
  });

  app.get(base + "/:shareId/access", quota, async (req, reply) => {
    const { shareId } = shareParams.parse(req.params);
    return respond(db, reply, 200, async tx => access(tx, await lockTrip(tx, shareId), actor(req)));
  });

  app.post(base + "/:shareId/invitations", quota, async (req, reply) => {
    const { shareId } = shareParams.parse(req.params);
    const input = inviteInput.parse(req.body);
    return respond(db, reply, 201, async tx => invite(tx, await lockTrip(tx, shareId), actor(req), input));
  });

  app.delete(base + "/:shareId/invitations/:id", quota, async (req, reply) => {
    const { shareId, id } = shareParams.extend(idParams.shape).parse(req.params);
    return respond(db, reply, 204, async tx => {
      const trip = await lockTrip(tx, shareId);
      const where = and(eq(invitations.shareId, shareId), eq(invitations.id, id));
      const [invitation] = await tx.select({ role: invitations.role }).from(invitations).where(where);
      if (!invitation) throw unavailable();
      if (!canManage(await roleFor(tx, trip, actor(req)), invitation.role)) throw forbidden();
      await tx.delete(invitations).where(where);
    });
  });

  app.post(base + "/accept", quota, async (req, reply) => {
    const input = acceptInput.parse(req.body);
    return respond(db, reply, 200, tx => accept(tx, actor(req), input));
  });

  app.delete(base + "/inbox/:id", quota, async (req, reply) => {
    const { id } = idParams.parse(req.params);
    return respond(db, reply, 204, async tx => {
      const match = and(eq(invitations.id, id), eq(invitations.recipientId, actor(req)))!;
      await pendingInvite(tx, match);
      await tx.delete(invitations).where(match);
    });
  });

  app.patch(base + "/:shareId/members/:userId", quota, async (req, reply) => {
    const { role } = roleInput.parse(req.body);
    return respond(db, reply, 204, tx => changeMember(tx, req, role));
  });
  app.delete(base + "/:shareId/members/:userId", quota, async (req, reply) =>
    respond(db, reply, 204, tx => changeMember(tx, req)));
}

// Build a separate view for collaboration. Never serialize the owner's private snapshot.
function project(shareId: string, trip: Trip): Trip {
  const { name, destination, destinations, startDate, endDate, totalDays, routeMode, travelers, createdAt } = trip;
  return {
    id: shareId, name, destination, destinations, currency: trip.currency, visitedDestinationIds: trip.visitedDestinationIds, startDate, endDate, totalDays, routeMode, travelers,
    createdAt, createdBy: "Organizer", visibility: "private",
    activities: trip.activities.map(({ details, ...activity }) => activity),
    members: [], polls: [], media: [], tripExpenses: [], likedBy: [], comments: [],
  };
}

async function itinerary(tx: Tx, req: FastifyRequest, input?: z.infer<typeof itineraryInput> | z.infer<typeof itineraryLockInput>) {
  const { shareId } = shareParams.parse(req.params);
  const key = await lockTrip(tx, shareId);
  const role = await roleFor(tx, key, actor(req));
  if (!role || (input && role === "follower")) throw forbidden();
  const [row] = await tx.select().from(trips).where(eq(trips.shareId, shareId));
  const current = row.snapshot!;
  if (!input) return { role, revision: row.revision, locked: row.itineraryLocked, trip: project(shareId, current) };
  if ("locked" in input) {
    if (role !== "owner" && role !== "admin") throw forbidden();
    const revision = row.revision + Number(row.itineraryLocked !== input.locked);
    if (revision !== row.revision) {
      await tx.update(trips).set({ itineraryLocked: input.locked, revision, collabRevision: revision })
        .where(eq(trips.shareId, shareId));
    }
    return { role, revision, locked: input.locked, trip: project(shareId, current) };
  }
  if (row.itineraryLocked) {
    throw new AccessError(409, "ITINERARY_LOCKED", "The itinerary is locked. Ask an owner or admin to unlock it.");
  }
  if (input.revision !== row.revision) {
    throw new AccessError(409, "STALE", "The itinerary changed. Reload before editing again.");
  }

  const details = new Map(current.activities.map(a => [a.id, a.details]));
  const patch: Partial<Trip> = {};
  if (input.visitedDestinationIds !== undefined) patch.visitedDestinationIds = input.visitedDestinationIds;
  if (input.totalDays !== undefined && input.totalDays !== current.totalDays) {
    if (input.totalDays < itineraryLength(current)) {
      throw new AccessError(400, "DURATION", "Shared edits can only extend a trip.");
    }
    patch.totalDays = input.totalDays;
    if (current.startDate) {
      patch.endDate = new Date(Date.parse(current.startDate) + (input.totalDays - 1) * 86400000)
        .toISOString().slice(0, 10);
    }
  }
  const updatedAt = new Date(Math.max(Date.now(), row.updatedAt.getTime()));
  const snapshot = tripSchema.parse({
    ...current, ...patch, updatedAt: updatedAt.toISOString(), routeMode: input.routeMode ?? current.routeMode,
    activities: input.activities.map(activity => {
      if (activity.details) throw new AccessError(400, "PRIVATE", "Category details are private.");
      return { ...activity, details: details.get(activity.id) };
    }),
  });
  const revision = row.revision + 1;
  await tx.update(trips).set({ snapshot, revision, collabRevision: revision, updatedAt })
    .where(eq(trips.shareId, shareId));
  return { role, revision, locked: false, trip: project(shareId, snapshot) };
}
