import { z } from "zod";

export const pollType = z.enum(["single", "multiple", "yesno"]);
const pollText = z.string().trim().regex(/^[^\u0000]*$/, "Remove unsupported characters.");
const label = pollText.min(1).max(200);
const index = z.int().min(0).max(11);
const choices = z.array(index).max(12).refine(values => new Set(values).size === values.length, "Duplicate choice");
const note = pollText.max(1000).optional();
const fields = {
  title: label, type: pollType, description: pollText.max(4096).optional(),
  deadline: z.iso.datetime().optional(),
};

export const newPoll = z.strictObject({
  ...fields, options: z.array(label).max(12),
}).superRefine((poll, ctx) => {
  const error = (message: string) => ctx.addIssue({ code: "custom", message });
  if (poll.type === "yesno") {
    if (poll.options.length) error("Yes and No are provided automatically.");
  } else if (poll.options.length < 2) error("Enter at least two options.");
  if (new Set(poll.options.map(value => value.normalize("NFC").toLowerCase())).size !== poll.options.length) {
    error("Each option must be different.");
  }
  if (poll.deadline && Date.parse(poll.deadline) <= Date.now()) error("Choose a future deadline.");
});
export type NewPoll = z.infer<typeof newPoll>;
export const pollLabels = (poll: NewPoll) => poll.type === "yesno" ? ["Yes", "No"] : poll.options;

const id = z.uuid();
export const pollChange = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("create"), poll: newPoll }),
  z.strictObject({ op: z.literal("vote"), id, choices }),
  z.strictObject({ op: z.literal("close"), id, decision: index.optional(), decisionNote: note }),
  z.strictObject({ op: z.literal("delete"), id }),
]);
export type PollChange = z.infer<typeof pollChange>;
const decisionPoll = z.object({
  ...fields, id, creator: label, createdAt: z.iso.datetime(), closedAt: z.iso.datetime().optional(),
  decision: index.optional(), decisionNote: note, canVote: z.boolean(), canManage: z.boolean(),
  options: z.array(z.object({ label, count: z.int().nonnegative() })).min(2).max(12),
  voterCount: z.int().nonnegative(), leaders: choices, myChoices: choices,
});
export type DecisionPoll = z.infer<typeof decisionPoll>;
export const pollBoard = z.object({ canCreate: z.boolean(), polls: z.array(decisionPoll) });
export type PollBoard = z.infer<typeof pollBoard>;

export function validBallot(type: NewPoll["type"], size: number, values: number[]) {
  return (type === "multiple" || values.length <= 1) && values.length === new Set(values).size &&
    values.every(value => Number.isInteger(value) && value >= 0 && value < size);
}

export function pollResults(labels: string[], ballots: Iterable<number[]>) {
  return pollSummary(labels, Array.from(ballots, choices => ({ choices, count: 1 })));
}

// The group API aggregates identical ballots in PostgreSQL before computing totals.
export function pollSummary(labels: string[], groups: Iterable<{ choices: number[]; count: number }>) {
  const options = labels.map(label => ({ label, count: 0 }));
  let voterCount = 0;
  for (const { choices, count } of groups) {
    if (!choices.length) continue;
    voterCount += count;
    for (const choice of choices) options[choice].count += count;
  }
  const top = Math.max(0, ...options.map(option => option.count));
  const leaders = options.flatMap((option, i) => top && option.count === top ? [i] : []);
  return { voterCount, options, leaders };
}
