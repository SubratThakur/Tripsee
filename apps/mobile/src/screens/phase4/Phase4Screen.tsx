import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AppTopHeader } from "../../components/ui/AppTopHeader";
import { Card, ScreenShell } from "../../components/ui/ScreenShell";
import { AppState } from "../../state/types";
import { colors, spacing, typography } from "../../theme/tokens";

type Props = {
  state: AppState;
  onAddMediaItem: (item: { day: string; photos: number; videos: number }) => void;
};

export function Phase4Screen({ state, onAddMediaItem }: Props) {
  const [day, setDay] = useState("");
  const [photos, setPhotos] = useState("");
  const [videos, setVideos] = useState("");
  const totalPhotos = useMemo(() => state.mediaItems.reduce((acc, item) => acc + item.photos, 0), [state.mediaItems]);
  const totalVideos = useMemo(() => state.mediaItems.reduce((acc, item) => acc + item.videos, 0), [state.mediaItems]);

  return (
    <ScreenShell>
      <AppTopHeader
        title="Phase 4 - Media & Insights"
        subtitle="Relive screens designed for emotional value and quick post-trip summary."
      />
      <Card>
        <Text style={styles.sectionTitle}>Add Media Summary</Text>
        <Field label="Day / Destination" value={day} onChangeText={setDay} placeholder="Day 2 - Kyoto" />
        <Field label="Photos" value={photos} onChangeText={setPhotos} placeholder="24" keyboardType="numeric" />
        <Field label="Videos" value={videos} onChangeText={setVideos} placeholder="3" keyboardType="numeric" />
        <PrimaryButton
          label="Save Media Group"
          onPress={() => {
            const p = Number(photos || "0");
            const v = Number(videos || "0");
            if (!day.trim() || Number.isNaN(p) || Number.isNaN(v)) return;
            onAddMediaItem({ day: day.trim(), photos: p, videos: v });
            setDay("");
            setPhotos("");
            setVideos("");
          }}
        />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Media by Day</Text>
        {state.mediaItems.map((item) => (
          <Item key={item.id} day={item.day} photos={item.photos} videos={item.videos} />
        ))}
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Insights Snapshot</Text>
        <Insight label="Days captured" value={`${state.mediaItems.length}`} />
        <Insight label="Total photos" value={`${totalPhotos}`} />
        <Insight label="Total videos" value={`${totalVideos}`} />
        <Insight label="Memories captured" value={`${totalPhotos + totalVideos} assets`} />
      </Card>
    </ScreenShell>
  );
}

function Item({ day, photos, videos }: { day: string; photos: number; videos: number }) {
  return (
    <View style={styles.row}>
      <Text style={styles.day}>{day}</Text>
      <Text style={styles.meta}>{photos} photos • {videos} videos</Text>
    </View>
  );
}

function Insight({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.day}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  keyboardType?: "default" | "numeric";
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        keyboardType={props.keyboardType}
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
  fieldLabel: { color: colors.textSecondary, fontWeight: "600", fontSize: typography.caption },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 1,
    color: colors.textPrimary,
  },
  primaryButton: { backgroundColor: colors.primary, borderRadius: 10, alignItems: "center", paddingVertical: spacing.sm + 2, marginTop: spacing.xs },
  primaryButtonText: { color: "#fff", fontWeight: "700" },
  row: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, gap: spacing.xs },
  day: { color: colors.textPrimary, fontWeight: "600", fontSize: typography.body },
  meta: { color: colors.textSecondary, fontSize: typography.caption },
  value: { color: colors.primary, fontWeight: "700" },
});
