import React, { useEffect, useState } from "react";
import { AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { destinationsFor, type OfflineSnapshot, type OfflineTrip } from "@tripsee/shared";
import { readSession } from "../startup/sessionStore";
import { defaultOfflineTrip, eligibleTrips, readOffline } from "../offline/cache";
import { createActions } from "../state/usePersistedAppState";
import { privateBoard } from "../state/privatePolls";
import { privateLedger } from "../state/privateExpenses";
import { colors, radius, spacing, typography } from "../theme/tokens";
import { currentDay, formatShortDate } from "./dateUtils";
import { pinText } from "./pin";
import { Brand } from "./Welcome";
import { LaunchScreen } from "./LaunchScreen";
import { Disclosure, PanelButton } from "./PanelControls";
import { ExpensePanel } from "./ExpensePanel";
import { PollPanel } from "./PollPanel";
import { ItineraryView } from "./TripWorkspace";

// This tree never mounts account sync, editing screens or an outbox.
const noWrites = createActions(() => {});
const rejectChange = async () => false;
const tabs = ["Plan", "Details", "Polls", "Expenses"] as const;
const roles = { owner: "Owner", admin: "Admin", traveler: "Traveler", follower: "Follower" };

export function OfflineTrips({ offline, retry, logout }: {
  offline: boolean; retry: () => void; logout: () => void;
}) {
  const [snapshot, setSnapshot] = useState<OfflineSnapshot | null>();
  // Undefined opens the default trip. Null represents an explicit return to the list.
  const [selected, select] = useState<string | null>();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let active = true;
    void readSession().then(saved => {
      if (active) setSnapshot(saved ? readOffline(saved) ?? null : null);
    }).catch(() => { if (active) setSnapshot(null); });
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") setNow(new Date());
    });
    return () => { active = false; listener.remove(); };
  }, []);
  useEffect(() => {
    if (!snapshot) return;
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const next = Math.min(midnight.getTime(), Date.parse(snapshot.expiresAt));
    if (next <= now.getTime()) return;
    const timer = setTimeout(() => setNow(new Date()), Math.max(1, next - Date.now()));
    return () => clearTimeout(timer);
  }, [snapshot, now]);
  const trips = snapshot ? eligibleTrips(snapshot, snapshot.userId, now) : [];
  const current = selected === undefined ? defaultOfflineTrip(trips) : trips.find(row => row.shareId === selected);
  const viewingTrip = current !== undefined;
  useEffect(() => {
    if (!viewingTrip) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => { select(null); return true; });
    return () => back.remove();
  }, [viewingTrip]);

  if (snapshot === undefined) return <LaunchScreen status="Checking saved trips…" />;
  if (!snapshot || !trips.length) return <LaunchScreen problem={offline ? "You’re offline" : "Can’t reach TripSee"}
    status="No ongoing trips are available offline. Reconnect to check your trips." retry={retry} />;
  return <SafeAreaView testID="offline-trips" style={s.root}>
    <View style={s.top}>
      {current ? <PanelButton text="‹ Trips" label="Back to offline trips" onPress={() => select(null)} /> : <Brand compact />}
      <PanelButton text="Reconnect" id="launch-retry" onPress={retry} />
    </View>
    <View style={s.banner}>
      <Ionicons name="cloud-offline-outline" size={20} color={colors.gold} />
      <View style={{ flex: 1 }}>
        <Text accessibilityLiveRegion="polite" style={s.offline}>Offline · View only</Text>
        <Text style={s.caption}>Saved {new Date(snapshot.savedAt).toLocaleString()}</Text>
      </View>
    </View>
    {current ? <OfflineDetail key={current.shareId} item={current} /> :
      <ScrollView contentContainerStyle={s.content}>
        <Text accessibilityRole="header" style={s.title}>Ongoing trips</Text>
        {trips.map(({ trip, role, shareId }) => <Pressable key={shareId} accessibilityRole="button"
          onPress={() => select(shareId)} style={({ pressed }) => [s.card, pressed && { opacity: 0.7 }]}>
          <Text style={s.label}>{roles[role]} · Day {currentDay(trip, now)}</Text>
          <Text style={s.heading}>{trip.name}</Text>
          <Text style={s.body}>{destinationsFor(trip).map(d => d.name).join(" → ")}</Text>
          <Text style={s.caption}>{formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}</Text>
        </Pressable>)}
        <Text style={s.caption}>Reconnect to edit or see the latest changes.</Text>
        <PanelButton text="Log out" onPress={logout} />
      </ScrollView>}
  </SafeAreaView>;
}

function OfflineDetail({ item }: { item: OfflineTrip }) {
  const [section, select] = useState<typeof tabs[number]>("Plan");
  const { trip, ledger, board, members, role } = item;
  const owner = members.find(member => member.role === "owner");
  return <>
    <Text accessibilityRole="header" style={[s.heading, s.name]}>{trip.name}</Text>
    <View style={s.tabs}>
      {tabs.map(tab => <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: tab === section }}
        onPress={() => select(tab)} style={[s.tab, tab === section && s.active]}>
        <Text style={tab === section ? s.label : s.body}>{tab}</Text>
      </Pressable>)}
    </View>
    {section === "Plan" ? <ItineraryView offline trip={trip} canEdit={false} actions={noWrites} showMap={false} /> :
      <ScrollView key={section} contentContainerStyle={s.content}>
        {section === "Details" && <>
          <Text style={s.body}>{formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)} · {roles[role]}</Text>
          {!!trip.summary && <Text style={s.body}>{trip.summary}</Text>}
          {destinationsFor(trip).map((d, i) => <View key={d.id} style={s.card}>
            <Text style={s.heading}>{i + 1}. {d.name} · {trip.visitedDestinationIds?.includes(d.id) ? "Visited" : "Pending"}</Text>
            {!!d.location && <Text selectable style={s.body}>{d.location}</Text>}
            {d.lat != null && d.lng != null && <Text selectable style={s.caption}>{pinText(d.lat, d.lng)}</Text>}
          </View>)}
          <Disclosure title="Group" id="offline-group">
            {members.map(m => <Text key={m.userId} style={s.body}>{m.name} · {roles[m.role]}</Text>)}
            {trip.members.filter(m => m.id !== "owner").map(m => <Text key={m.id} style={s.body}>{m.name} · {roles[m.role]} {m.contact}</Text>)}
          </Disclosure>
          {!!trip.comments.length && <Disclosure title="Discussion" id="offline-comments">
            {trip.comments.map(c => <Text key={c.id} style={s.body}>{c.author} · {c.message}</Text>)}
          </Disclosure>}
          {!!trip.media.length && <Disclosure title="Media" id="offline-media">
            {trip.media.map(m => <Text key={m.id} style={s.body}>{m.day ? "Day " + m.day : "Unscheduled"} · {m.caption || m.type}</Text>)}
          </Disclosure>}
        </>}
        {section === "Polls" && <>
          <PollPanel readOnly shared board={board} busy={false} onChange={rejectChange} />
          {role === "owner" && <PollPanel readOnly shared={false} busy={false} onChange={rejectChange}
            board={privateBoard(trip, owner?.name ?? trip.createdBy, false)} />}
        </>}
        {section === "Expenses" && <>
          <ExpensePanel readOnly shared ledger={ledger} busy={false} onChange={rejectChange} />
          {role === "owner" && <ExpensePanel readOnly shared={false} busy={false} onChange={rejectChange}
            ledger={privateLedger(trip, false).ledger} />}
        </>}
      </ScrollView>}
  </>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  banner: { flexDirection: "row", alignItems: "center", margin: spacing.lg, backgroundColor: colors.surface,
    padding: spacing.md, gap: spacing.md, borderRadius: radius.md },
  offline: { color: colors.gold, fontSize: typography.body, fontWeight: "700" },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  card: { backgroundColor: colors.surface, padding: spacing.lg, gap: spacing.sm, borderRadius: radius.lg },
  title: { color: colors.textPrimary, fontSize: 28, fontWeight: "800" },
  name: { marginHorizontal: spacing.lg },
  heading: { color: colors.textPrimary, fontSize: 20, fontWeight: "700" },
  label: { color: colors.mint, fontWeight: "700", fontSize: typography.body },
  body: { color: colors.textPrimary, fontSize: typography.body },
  caption: { color: colors.textSecondary, fontSize: typography.caption },
  tabs: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-around", marginTop: spacing.sm },
  tab: { paddingHorizontal: spacing.sm, minHeight: 48, justifyContent: "center" },
  active: { borderBottomWidth: 3, borderColor: colors.mint },
});
