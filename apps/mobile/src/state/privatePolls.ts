import { pollResults, validBallot, type PollBoard } from "@tripsee/shared";
import type { Trip, TripPoll } from "./types";

export function pollOpen(poll: TripPoll, now: number) {
  return !poll.closedAt && (!poll.deadline || Date.parse(poll.deadline) > now);
}

// Private planner snapshots store names on options. Group ballots never use this path.
export function privateBoard(trip: Trip, user: string, canEdit: boolean, now = Date.now()): PollBoard {
  return {
    canCreate: canEdit,
    polls: trip.polls.map(poll => {
      const ballots = new Map<string, number[]>();
      poll.options.forEach((option, index) => {
        for (const voter of new Set(option.voters)) {
          const ballot = ballots.get(voter) ?? [];
          ballot.push(index);
          ballots.set(voter, ballot);
        }
      });
      return {
        id: poll.id, title: poll.title, description: poll.description, type: poll.type,
        creator: poll.createdBy, createdAt: poll.createdAt, deadline: poll.deadline,
        closedAt: poll.closedAt, decision: poll.decision, decisionNote: poll.decisionNote,
        canVote: canEdit && pollOpen(poll, now), canManage: canEdit, myChoices: ballots.get(user) ?? [],
        ...pollResults(poll.options.map(option => option.label), ballots.values()),
      };
    }),
  };
}

export function setPrivateBallot(poll: TripPoll, voter: string, choices: number[], now: number): TripPoll {
  if (!pollOpen(poll, now) || !validBallot(poll.type, poll.options.length, choices)) return poll;
  const selected = new Set(choices);
  if (poll.options.every((o, i) => o.voters.includes(voter) === selected.has(i))) return poll;
  return { ...poll, options: poll.options.map((option, i) => {
    const voters = option.voters.filter(name => name !== voter);
    if (selected.has(i)) voters.push(voter);
    return { ...option, voters };
  }) };
}
