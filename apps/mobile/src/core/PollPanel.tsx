import { Alert } from "../components/Alert";
import { Disclosure, PanelButton as Button } from "./PanelControls";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { clockTime, newPoll, type DecisionPoll, type PollBoard, type PollChange } from "@tripsee/shared";
import { colors, radius, spacing, typography } from "../theme/tokens";
import { DateField } from "./DateField";
import { toISODate } from "./dateUtils";

type Props = {
  board: PollBoard;
  readOnly?: boolean;
  busy: boolean;
  shared: boolean;
  onChange: (change: PollChange) => Promise<boolean>;
};
type Controls = Pick<Props, "onChange" | "busy">;
const types = ["single", "multiple", "yesno"] as const;
const labels = { single: "Single choice", multiple: "Multiple choice", yesno: "Yes or no" };

function Field({ id, label, value, onChange, busy, limit }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
  limit: number;
}) {
  return (
    <View style={s.field}>
      <Text style={s.meta}>{label}</Text>
      <TextInput testID={id} accessibilityLabel={label} editable={!busy} accessibilityState={{ disabled: busy }} value={value} onChangeText={onChange}
        maxLength={limit} style={s.input} multiline={limit > 200} />
    </View>
  );
}

function Compose({ busy, onChange, onClose }: Controls & { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<DecisionPoll["type"]>("single");
  const [options, setOptions] = useState(["", ""]);
  const [date, setDate] = useState<string>();
  const [time, setTime] = useState("18:00");
  const [error, setError] = useState("");

  async function submit() {
    let deadline: string | undefined;
    if (date) {
      if (!clockTime.test(time)) return setError("Enter a 24-hour time such as 18:30.");
      const local = new Date(`${date}T${time}:00`);
      if (toISODate(local) !== date || local.getHours() !== Number(time.slice(0, 2)) || local.getMinutes() !== Number(time.slice(3))) {
        return setError("That time does not exist on this date. Choose another time.");
      }
      if (local.getTime() <= Date.now()) return setError("Choose a deadline in the future.");
      deadline = local.toISOString();
    }
    if (!title.trim()) return setError("Enter a question.");
    if (type !== "yesno" && options.some(option => !option.trim())) return setError("Fill in or remove each empty option.");
    const parsed = newPoll.safeParse({
      title: title.trim(), type, description: description.trim() || undefined, deadline,
      options: type === "yesno" ? [] : options.map(option => option.trim()),
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setError("");
    if (await onChange({ op: "create", poll: parsed.data })) onClose();
  }

  return (
    <View style={s.card}>
      <Text style={s.heading} accessibilityRole="header">New poll</Text>
      <Field id="poll-title" label="Question" value={title} onChange={setTitle} busy={busy} limit={200} />
      <View style={s.row}>
        {types.map(option => (
          <Button key={option} id={`poll-type-${option}`} text={option === "single" ? "Single" : option === "multiple" ? "Multiple" : "Yes / No"} label={labels[option]} selected={type === option}
            onPress={() => setType(option)} disabled={busy} />
        ))}
      </View>
      {type === "yesno" ? (
        <Text style={s.meta}>Voters choose Yes or No.</Text>
      ) : (
        <>
          {options.map((option, index) => (
            <View key={index} style={s.optionRow}>
              <Field id={`poll-option-${index + 1}`} label={`Option ${index + 1}`} value={option}
                onChange={text => setOptions(options.map((value, i) => i === index ? text : value))} busy={busy} limit={200} />
              {options.length > 2 && (
                <Button id={`poll-remove-${index + 1}`} text="Remove" label={`Remove option ${index + 1}`} disabled={busy}
                  onPress={() => setOptions(options.filter((_, i) => i !== index))} />
              )}
            </View>
          ))}
          {options.length < 12 && (
            <Button id="poll-add-option" text="+ Add option" onPress={() => setOptions([...options, ""])} disabled={busy} />
          )}
        </>
      )}
      <Disclosure id="poll-options" title="Description and deadline" summary={date}>
        <Field id="poll-description" label="Description (optional)" value={description} onChange={setDescription} busy={busy} limit={4096} />
        <DateField label="Deadline (optional)" placeholder="No deadline" value={date} onChange={setDate}
          minimumDate={new Date(new Date().setHours(0, 0, 0, 0))} />
        {date && <Field id="poll-time" label="Local time (HH:mm)" value={time} onChange={setTime} busy={busy} limit={5} />}
      </Disclosure>
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={s.warning}>{error}</Text>}
      <View style={s.row}>
        <Button id="poll-cancel" text="Cancel" disabled={busy} onPress={onClose} />
        <Button primary id="poll-create" text="Create poll" disabled={busy} onPress={submit} />
      </View>
    </View>
  );
}

type PollProps = Controls & { poll: DecisionPoll; id: string };

function Finalize({ poll, id, busy, onChange, cancel }: PollProps & { cancel: () => void }) {
  const [decision, setDecision] = useState<number>();
  const [note, setNote] = useState("");
  const selected = decision === undefined ? "No decision" : poll.options[decision].label;

  function confirm() {
    Alert.alert("Close this poll?", `${poll.title}\n${selected}\nThis ends voting permanently.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Close poll", onPress: async () => {
        if (await onChange({ op: "close", id: poll.id, decision, decisionNote: note.trim() || undefined })) cancel();
      } },
    ]);
  }

  return (
    <View style={s.stack}>
      <Text style={s.body}>Choose a final decision or close without one. Vote counts stay visible.</Text>
      <View style={s.row}>
        <Button id={id + "-no-decision"} text="No decision" selected={decision === undefined}
          disabled={busy} onPress={() => setDecision(undefined)} />
        {poll.options.map((option, i) => (
          <Button key={i} id={`${id}-decision-${i + 1}`} text={option.label} selected={decision === i}
            disabled={busy} onPress={() => setDecision(i)} />
        ))}
      </View>
      <Field id={id + "-note"} label="Decision note (optional)" value={note} onChange={setNote} busy={busy} limit={1000} />
      <View style={s.row}>
        <Button id={id + "-cancel"} text="Cancel" onPress={cancel} disabled={busy} />
        <Button primary id={id + "-finalize"} text="Confirm closing" onPress={confirm} disabled={busy} />
      </View>
    </View>
  );
}

function PollCard({ poll, id, busy, onChange, now }: PollProps & { now: number }) {
  const [closing, setClosing] = useState(false);
  const expired = !!poll.deadline && Date.parse(poll.deadline) <= now;
  const ended = expired || !!poll.closedAt;
  const canVote = !ended && poll.canVote && !closing;
  const leaders = poll.leaders.map(index => poll.options[index]?.label).filter(Boolean);
  const votes = poll.voterCount === 1 ? "1 voter" : `${poll.voterCount} voters`;
  const result = leaders.length === 0 ? (ended ? "No votes" : "No votes yet") : leaders.length > 1
    ? `Tie · ${leaders.join(" · ")}`
    : `${ended ? "Most votes" : "Leading"} · ${leaders[0]}`;

  function vote(index: number) {
    if (!canVote || busy || (poll.deadline && Date.parse(poll.deadline) <= Date.now())) return;
    const choices = poll.myChoices.includes(index)
      ? poll.myChoices.filter(choice => choice !== index)
      : poll.type === "multiple" ? [...poll.myChoices, index] : [index];
    void onChange({ op: "vote", id: poll.id, choices });
  }

  function remove() {
    Alert.alert("Delete poll?", `This removes “${poll.title}” and all votes and decisions.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void onChange({ op: "delete", id: poll.id }) },
    ]);
  }

  return (
    <View style={s.card} testID={id}>
      <View style={s.group}>
        <Text style={s.meta}>{labels[poll.type]} · By {poll.creator}</Text>
        <Text accessibilityRole="header" style={s.heading}>{poll.title}</Text>
        {!!poll.description && <Text style={s.body}>{poll.description}</Text>}
        {!!poll.deadline && (
          <Text style={expired && !poll.closedAt ? s.warning : s.meta}>
            {expired && !poll.closedAt ? "Voting ended" : "Deadline"} · {new Date(poll.deadline).toLocaleString()}
          </Text>
        )}
      </View>
      {!!poll.closedAt && (
        <View style={s.decision} testID={id + "-result"}>
          <Text style={s.meta}>Closed · {new Date(poll.closedAt).toLocaleString()}</Text>
          <Text style={s.success}>{poll.decision === undefined || !poll.options[poll.decision] ? "No final decision" : `Decision · ${poll.options[poll.decision].label}`}</Text>
          {!!poll.decisionNote && <Text style={s.body}>{poll.decisionNote}</Text>}
        </View>
      )}
      <Text accessibilityLiveRegion="polite" style={s.body}>{votes} · {result}</Text>
      {canVote && (
        <Text style={s.meta}>
          {poll.type === "multiple" ? "Choose one or more options." : "Choose one option."} Tap again to withdraw. Votes save immediately.
        </Text>
      )}
      {poll.options.map(({ count, label }, i) => {
        const chosen = poll.myChoices.includes(i);
        const percent = poll.voterCount ? Math.round(100 * count / poll.voterCount) : 0;
        const tally = `${count} ${count === 1 ? "vote" : "votes"} · ${percent}%`;
        return (
          <Pressable key={i} testID={`${id}-choice-${i + 1}`}
            accessibilityRole={canVote ? "button" : "text"}
            accessibilityState={canVote ? { selected: chosen, disabled: busy } : undefined}
            accessibilityLabel={`${label}, ${tally}${chosen ? ", your vote" : ""}`}
            accessibilityHint={canVote ? (chosen ? "Withdraw your vote for this option" : "Vote for this option") : undefined}
            disabled={!canVote || busy} onPress={() => vote(i)} style={({ pressed }) => [s.choice, chosen && s.selected, pressed && s.dim]}>
            <View style={s.row}>
              {chosen && <Ionicons name="checkmark-circle" color={colors.mint} size={18} />}
              <Text style={s.option}>{label}</Text>
              <Text style={s.meta}>{tally}</Text>
            </View>
            <View style={s.track}>
              <View style={[s.fill, chosen && s.voted, { width: `${percent}%` }]} />
            </View>
          </Pressable>
        );
      })}
      {poll.type === "multiple" && <Text style={s.meta}>Percentages use the number of voters. Totals can exceed 100%.</Text>}
      {poll.canManage && (
        closing && !poll.closedAt
          ? <Finalize poll={poll} id={id} busy={busy} onChange={onChange} cancel={() => setClosing(false)} />
          : <Disclosure id={id + "-actions"} title="Manage poll">
            <View style={s.row}>
              {!poll.closedAt && <Button id={id + "-close"} text={expired ? "Finalize poll" : "Close poll"} label={`Close ${poll.title}`}
                onPress={() => setClosing(true)} disabled={busy} />}
              <Button id={id + "-delete"} text="Delete" label={`Delete ${poll.title}`} danger onPress={remove} disabled={busy} />
            </View>
          </Disclosure>
      )}
    </View>
  );
}

export function PollPanel({ board, busy, shared, onChange, readOnly }: Props) {
  const canCreate = !readOnly && board.canCreate;
  const [composing, setComposing] = useState(false);
  const [now, setNow] = useState(Date.now);
  // One timer per board, including read-only viewers. Recheck after device sleep.
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const subscription = AppState.addEventListener("change", state => { if (state === "active") refresh(); });
    const deadlines = board.polls.flatMap(poll => poll.deadline && !poll.closedAt ? [Date.parse(poll.deadline)] : []);
    const next = Math.min(...deadlines.filter(timestamp => timestamp > now));
    const timer = Number.isFinite(next)
      ? setTimeout(refresh, Math.max(1, Math.min(next - Date.now(), 2_147_483_647))) : undefined;
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, [board.polls, now]);

  return (
    <View style={s.stack}>
      <View style={s.row}>
        {!composing && <Text style={s.heading} accessibilityRole="header">{shared ? "Shared polls" : "Private polls"}</Text>}
        {busy && <ActivityIndicator accessibilityLabel="Updating polls" color={colors.mint} />}
        {canCreate && !composing && <Button primary id="poll-add" text="New poll" disabled={busy} onPress={() => setComposing(true)} />}
      </View>
      {composing && canCreate && <Compose busy={busy} onChange={onChange} onClose={() => setComposing(false)} />}
      {shared && !readOnly && !board.canCreate && <Text style={s.meta}>Read only · Followers can view results but can’t vote.</Text>}
      {!board.polls.length && !composing && (
        <Text style={s.meta}>No polls yet.{canCreate
          ? shared ? " Ask your group to choose a restaurant or activity." : " Add a poll to compare ideas for your trip."
          : " Results will appear here when a poll is added."}</Text>
      )}
      {!composing && board.polls.map((poll, index) => (
        <PollCard key={poll.id} id={`poll-${index + 1}`} poll={readOnly ? { ...poll, canManage: false, canVote: false } : poll} now={now} onChange={onChange} busy={busy} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.md },
  group: { gap: spacing.sm },
  field: { flexGrow: 1, flexShrink: 1, gap: spacing.xs },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  optionRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  card: { borderRadius: radius.lg, backgroundColor: colors.surface, padding: spacing.md, gap: spacing.md },
  input: { borderRadius: radius.sm, backgroundColor: colors.background, color: colors.textPrimary, fontSize: typography.body, minHeight: 48, padding: spacing.md },
  selected: { borderColor: colors.mint, backgroundColor: colors.accentSoft },
  dim: { opacity: 0.65 },
  heading: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "800", flexGrow: 1, flexShrink: 1 },
  body: { color: colors.textPrimary, fontSize: typography.body },
  meta: { color: colors.textSecondary, fontSize: typography.caption },
  option: { color: colors.textPrimary, fontSize: typography.body, fontWeight: "600", flexShrink: 1, flexGrow: 1 },
  success: { color: colors.mint, fontWeight: "700", fontSize: typography.body },
  warning: { color: colors.warning, fontSize: typography.body },
  choice: { minHeight: 52, justifyContent: "center", padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
  track: { height: 5, borderRadius: radius.pill, overflow: "hidden", backgroundColor: colors.borderStrong },
  fill: { height: "100%", backgroundColor: colors.gold },
  voted: { backgroundColor: colors.mint },
  decision: { borderLeftWidth: 3, borderLeftColor: colors.mint, paddingLeft: spacing.md, gap: spacing.xs },
});
