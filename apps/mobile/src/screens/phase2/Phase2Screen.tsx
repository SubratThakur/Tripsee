import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AppTopHeader } from "../../components/ui/AppTopHeader";
import { Card, ScreenShell } from "../../components/ui/ScreenShell";
import { AppState } from "../../state/types";
import { colors, spacing, typography } from "../../theme/tokens";

type Props = {
  state: AppState;
  onAddItineraryItem: (item: { title: string; time: string; category: string; notes?: string }) => void;
  onAddPoll: (title: string, options: string[]) => void;
  onVote: (pollId: string, optionId: string) => void;
};

export function Phase2Screen({ state, onAddItineraryItem, onAddPoll, onVote }: Props) {
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [category, setCategory] = useState("");
  const [pollTitle, setPollTitle] = useState("");
  const [option1, setOption1] = useState("");
  const [option2, setOption2] = useState("");

  return (
    <ScreenShell>
      <AppTopHeader
        title="Phase 2 - Itinerary & Polls"
        subtitle="Day planning and group decision flows with clean, glanceable cards."
      />
      <Card>
        <Text style={styles.sectionTitle}>Add Itinerary Activity</Text>
        <Field label="Activity" value={title} onChangeText={setTitle} placeholder="Visit Eiffel Tower" />
        <Field label="Time" value={time} onChangeText={setTime} placeholder="16:00" />
        <Field label="Category" value={category} onChangeText={setCategory} placeholder="Attraction" />
        <PrimaryButton
          label="Add to Itinerary"
          onPress={() => {
            if (!title.trim() || !time.trim()) return;
            onAddItineraryItem({ title: title.trim(), time: time.trim(), category: category.trim() || "General" });
            setTitle("");
            setTime("");
            setCategory("");
          }}
        />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Today Itinerary</Text>
        {state.itineraryItems.map((item) => (
          <Timeline key={item.id} time={item.time} title={item.title} meta={item.category} />
        ))}
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Create Poll</Text>
        <Field label="Question" value={pollTitle} onChangeText={setPollTitle} placeholder="Dinner place?" />
        <Field label="Option 1" value={option1} onChangeText={setOption1} placeholder="Local Restaurant" />
        <Field label="Option 2" value={option2} onChangeText={setOption2} placeholder="Street Food" />
        <PrimaryButton
          label="Add Poll"
          onPress={() => {
            if (!pollTitle.trim()) return;
            onAddPoll(pollTitle.trim(), [option1.trim(), option2.trim()]);
            setPollTitle("");
            setOption1("");
            setOption2("");
          }}
        />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Active Polls</Text>
        {state.polls.map((poll) => (
          <View key={poll.id} style={styles.pollWrap}>
            <Text style={styles.pollTitle}>{poll.title}</Text>
            {poll.options.map((opt) => (
              <Pressable key={opt.id} style={styles.voteRow} onPress={() => onVote(poll.id, opt.id)}>
                <Text style={styles.eventTitle}>{opt.label}</Text>
                <Text style={styles.voteCount}>{opt.votes} votes</Text>
              </Pressable>
            ))}
          </View>
        ))}
      </Card>
    </ScreenShell>
  );
}

function Timeline({ time, title, meta }: { time: string; title: string; meta: string }) {
  return (
    <View style={styles.timelineRow}>
      <Text style={styles.time}>{time}</Text>
      <View style={styles.timelineBody}>
        <Text style={styles.eventTitle}>{title}</Text>
        <Text style={styles.meta}>{meta}</Text>
      </View>
    </View>
  );
}

function Field(props: { label: string; value: string; onChangeText: (text: string) => void; placeholder: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={colors.textTertiary}
      />
    </View>
  );
}

function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.primaryButton} onPress={onPress}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: typography.h3, fontWeight: "700", color: colors.textPrimary, marginBottom: spacing.sm },
  fieldWrap: { marginBottom: spacing.sm, gap: spacing.xs },
  fieldLabel: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "600" },
  input: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 1,
    color: colors.textPrimary,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: spacing.sm + 2,
    alignItems: "center",
    marginTop: spacing.xs,
  },
  primaryButtonText: { color: "#fff", fontWeight: "700" },
  timelineRow: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.sm, borderBottomColor: colors.border, borderBottomWidth: 1 },
  time: { fontSize: typography.caption, color: colors.primary, width: 48, fontWeight: "700" },
  timelineBody: { flex: 1, gap: spacing.xs },
  eventTitle: { color: colors.textPrimary, fontSize: typography.body, fontWeight: "600" },
  meta: { color: colors.textSecondary, fontSize: typography.caption },
  pollWrap: { marginTop: spacing.xs },
  pollTitle: { color: colors.textPrimary, fontSize: typography.body, marginBottom: spacing.sm, fontWeight: "700" },
  voteRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm, borderBottomColor: colors.border, borderBottomWidth: 1 },
  voteCount: { color: colors.textSecondary, fontWeight: "600" },
});
