import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { pollLabels, pollSummary, validBallot, type PollBoard, type PollChange } from "@tripsee/shared";
import { AccessError } from "./accessError.js";
import type { Db } from "./db.js";
import { groupPolls, pollBallots, users } from "./schema.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Actor = { userId: string; role: "owner" | "admin" | "traveler" | "follower" };
type Poll = typeof groupPolls.$inferSelect;
const canManage = (actor: Actor, poll: Poll) => actor.role === "owner" || actor.role === "admin" ||
  (actor.role === "traveler" && actor.userId === poll.createdBy);
const open = (poll: Poll, now: number) => !poll.closedAt && (!poll.deadline || poll.deadline.getTime() > now);
const forbidden = () => new AccessError(403, "FORBIDDEN", "You cannot change this poll.");
const closed = () => new AccessError(409, "POLL_CLOSED", "Voting has ended. Refresh to see the results.");
const invalid = () => new AccessError(400, "INVALID_CHOICE", "Choose a valid option for this poll.");

async function changePoll(tx: Tx, shareId: string, actor: Actor, change: PollChange) {
  if (actor.role === "follower") throw forbidden();
  if (change.op === "create") {
    const [row] = await tx.select({ count: sql<number>`count(*)::int` }).from(groupPolls)
      .where(eq(groupPolls.shareId, shareId));
    if (row.count >= 100) throw new AccessError(400, "POLL_LIMIT", "Remove an old poll before adding another.");
    const { title, description, type, deadline } = change.poll;
    await tx.insert(groupPolls).values({
      shareId, title, description, type, options: pollLabels(change.poll), createdBy: actor.userId,
      deadline: deadline ? new Date(deadline) : null,
    });
    return;
  }

  const where = and(eq(groupPolls.shareId, shareId), eq(groupPolls.id, change.id));
  const [poll] = await tx.select().from(groupPolls).where(where);
  if (!poll) throw new AccessError(404, "POLL_MISSING", "Poll no longer available.");
  if (change.op === "vote") {
    if (!open(poll, Date.now())) throw closed();
    if (!validBallot(poll.type, poll.options.length, change.choices)) throw invalid();
    const { userId } = actor;
    if (!change.choices.length) {
      await tx.delete(pollBallots).where(and(eq(pollBallots.pollId, poll.id), eq(pollBallots.userId, userId)));
    } else {
      await tx.insert(pollBallots).values({ pollId: poll.id, userId, choices: change.choices })
        .onConflictDoUpdate({ target: [pollBallots.pollId, pollBallots.userId], set: { choices: change.choices } });
    }
    return;
  }
  if (!canManage(actor, poll)) throw forbidden();
  if (change.op === "delete") {
    await tx.delete(groupPolls).where(where);
    return;
  }
  if (poll.closedAt) throw closed();
  if (change.decision !== undefined && change.decision >= poll.options.length) throw invalid();
  await tx.update(groupPolls).set({
    closedAt: new Date(), decision: change.decision, decisionNote: change.decisionNote || null,
  }).where(where);
}

// Membership changes, deletion, close and vote all take the same live trip lock first.
export async function groupDecisions(tx: Tx, shareId: string, actor: Actor, change?: PollChange): Promise<PollBoard> {
  if (change) await changePoll(tx, shareId, actor, change);
  const rows = await tx.select({ poll: groupPolls, creator: sql<string | null>`${users.profile}->>'fullName'` })
    .from(groupPolls).leftJoin(users, eq(groupPolls.createdBy, users.id))
    .where(eq(groupPolls.shareId, shareId)).orderBy(desc(groupPolls.createdAt), desc(groupPolls.id));
  const canCreate = actor.role !== "follower";
  if (!rows.length) return { canCreate, polls: [] };
  const votes = await tx.select({ id: pollBallots.pollId, choices: pollBallots.choices,
    count: sql<number>`count(*)::int`,
    mine: sql<boolean>`bool_or(${pollBallots.userId} = ${actor.userId})` }).from(pollBallots)
    .where(inArray(pollBallots.pollId, rows.map(row => row.poll.id)))
    .groupBy(pollBallots.pollId, pollBallots.choices);
  const grouped = new Map<string, typeof votes>();
  for (const vote of votes) {
    const group = grouped.get(vote.id) ?? [];
    group.push(vote);
    grouped.set(vote.id, group);
  }
  const now = Date.now();
  return { canCreate, polls: rows.map(({ poll, creator }) => {
    const ballots = grouped.get(poll.id) ?? [];
    return {
      id: poll.id, title: poll.title, type: poll.type, description: poll.description ?? undefined,
      creator: creator ?? "Former member", createdAt: poll.createdAt.toISOString(),
      deadline: poll.deadline?.toISOString(), closedAt: poll.closedAt?.toISOString(),
      decision: poll.decision ?? undefined, decisionNote: poll.decisionNote ?? undefined,
      canManage: canManage(actor, poll), canVote: canCreate && open(poll, now),
      myChoices: ballots.find(b => b.mine)?.choices ?? [],
      ...pollSummary(poll.options, ballots),
    };
  }) };
}
