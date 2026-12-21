import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AppTopHeader } from "../../components/ui/AppTopHeader";
import { Card, ScreenShell } from "../../components/ui/ScreenShell";
import { AppState, UserProfile } from "../../state/types";
import { colors, spacing, typography } from "../../theme/tokens";

type Props = {
  state: AppState;
  onSaveUser: (user: UserProfile) => void;
  onAddTrip: (trip: {
    name: string;
    destination: string;
    startDate?: string;
    endDate?: string;
    totalDays?: number;
    visibility: "private" | "public";
    travelers: number;
    budget?: string;
  }) => void;
};

export function Phase1Screen({ state, onSaveUser, onAddTrip }: Props) {
  const [fullName, setFullName] = useState(state.user?.fullName ?? "");
  const [phone, setPhone] = useState(state.user?.phone ?? "");
  const [authMode, setAuthMode] = useState<"google" | "phone">(state.user?.authMode === "phone" ? "phone" : "google");
  const [tripName, setTripName] = useState("");
  const [destination, setDestination] = useState("");
  const [days, setDays] = useState("");

  const overview = useMemo(() => {
    const latest = state.trips[0];
    return {
      totalTrips: state.trips.length,
      latestTrip: latest ? `${latest.name} - ${latest.destination}` : "No trips yet",
    };
  }, [state.trips]);

  return (
    <ScreenShell>
      <AppTopHeader
        title="Phase 1 - Foundation"
        subtitle="Authentication, trip creation, and overview with local persistence."
      />

      <Card>
        <Text style={styles.sectionTitle}>Auth</Text>
        <View style={styles.toggleRow}>
          <ModeButton label="Google" active={authMode === "google"} onPress={() => setAuthMode("google")} />
          <ModeButton label="Phone" active={authMode === "phone"} onPress={() => setAuthMode("phone")} />
        </View>
        <Field label="Full name" value={fullName} onChangeText={setFullName} placeholder="Jigyasha Kumari" />
        {authMode === "phone" ? (
          <Field label="Phone number" value={phone} onChangeText={setPhone} placeholder="+91 9XXXXXXXXX" />
        ) : null}
        <PrimaryButton
          label="Save Profile Locally"
          onPress={() =>
            onSaveUser({
              fullName: fullName.trim() || "Traveler",
              authMode,
              phone: authMode === "phone" ? phone.trim() : undefined,
            })
          }
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Create Trip</Text>
        <Field label="Trip name" value={tripName} onChangeText={setTripName} placeholder="Japan Spring Escape" />
        <Field label="Destination" value={destination} onChangeText={setDestination} placeholder="Tokyo, Kyoto" />
        <Field label="Total days (optional)" value={days} onChangeText={setDays} placeholder="7" keyboardType="numeric" />
        <PrimaryButton
          label="Save Trip to Device"
          onPress={() => {
            if (!tripName.trim() || !destination.trim()) return;
            onAddTrip({
              name: tripName.trim(),
              destination: destination.trim(),
              totalDays: days ? Number(days) : undefined,
              visibility: "private",
              travelers: 1,
            });
            setTripName("");
            setDestination("");
            setDays("");
          }}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Overview</Text>
        <Stat label="Saved profile" value={state.user?.fullName ?? "Not saved"} />
        <Stat label="Trips on this device" value={String(overview.totalTrips)} />
        <Stat label="Latest trip" value={overview.latestTrip} />
      </Card>
    </ScreenShell>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  keyboardType?: "default" | "numeric" | "phone-pad";
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{props.label}</Text>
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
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

function ModeButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.modeButton, active && styles.modeButtonActive]} onPress={onPress}>
      <Text style={[styles.modeText, active && styles.modeTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: typography.h3, fontWeight: "700", color: colors.textPrimary, marginBottom: spacing.sm },
  toggleRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.sm },
  modeButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceMuted,
  },
  modeButtonActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  modeText: { color: colors.textSecondary, fontWeight: "600" },
  modeTextActive: { color: colors.primary },
  fieldWrap: { gap: spacing.xs, marginBottom: spacing.sm },
  label: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "600" },
  input: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    color: colors.textPrimary,
    fontSize: typography.body,
  },
  primaryButton: {
    marginTop: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: spacing.md,
  },
  primaryButtonText: { color: "#fff", fontWeight: "700", fontSize: typography.body },
  statRow: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: spacing.sm },
  statLabel: { color: colors.textSecondary, fontSize: typography.body },
  statValue: { color: colors.textPrimary, fontWeight: "600", maxWidth: "60%", textAlign: "right" },
});
