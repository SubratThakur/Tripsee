import { Alert } from "../components/Alert";
import { MemberActions, roleLabels as labels } from "./MemberActions";
import { Disclosure, PanelButton } from "./PanelControls";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { inviteInput, type Access, type Inbox, type MemberRole } from "@tripsee/shared";
import { ApiError } from "../api/client";
import { getAuthToken } from "../api/config";
import { inviteLink, parseInviteToken, sharingApi } from "../api/sharing";
import { colors, radius, spacing, typography } from "../theme/tokens";

const roles: MemberRole[] = ["follower", "traveler", "admin"];

function expiry(date: string) {
  return "Expires " + new Date(date).toLocaleString();
}

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    const code = (error.body as { error?: { code?: string } })?.error?.code;
    if (code === "INVITED") return "This account already has an invitation. Check Pending invitations.";
    if (code === "ALREADY_JOINED") return "This account is already a member. Refresh to see the latest access.";
    if (code === "NO_RECIPIENT") return "No TripSee account found. Check the email or share a single-use link.";
    switch (error.status) {
      case 400: return "Check the email address or invitation code.";
      case 401: return "Session expired. Please sign in again.";
      case 403: return "You don’t have permission for this action. Refresh to check access.";
      case 404: return "Trip, account or invitation unavailable. Check the details and refresh.";
      case 409: return "Access may have changed. Refresh to see the latest invitations and members.";
      case 410: return "This invitation is no longer valid. Ask for a new one.";
      case 429: return "Too many requests. Try again in a moment.";
    }
  }
  return "Couldn’t reach TripSee. Refresh to check whether your changes were saved.";
}

// Keep actions serialized. Never refresh or open a native share sheet after a session change.
function useSharing<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const session = useRef(getAuthToken());
  const mounted = useRef(false);
  const running = useRef(false);
  const active = useCallback(() => mounted.current && session.current === getAuthToken(), []);

  const run = useCallback(async (action?: () => Promise<string | void>) => {
    if (!active() || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action?.();
      if (!active()) return;
      if (result) setNotice(result);
      const updated = await load();
      if (active()) setData(updated);
    } catch (cause) {
      if (!active()) return;
      if (cause instanceof ApiError && [401, 403].includes(cause.status)) setData(undefined);
      setError(errorMessage(cause));
    } finally {
      running.current = false;
      if (active()) setBusy(false);
    }
  }, [active, load]);

  useEffect(() => {
    mounted.current = true;
    void run();
    return () => { mounted.current = false; };
  }, [run]);

  const status = (
    <View style={styles.stack}>
      {busy && <ActivityIndicator accessibilityLabel="Updating access" color={colors.mint} />}
      {notice && <Text accessibilityLiveRegion="polite" style={styles.success}>{notice}</Text>}
      {error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.warning}>{error}</Text>}
      {error && <PanelButton text="Try again" id="share-retry" disabled={busy} onPress={() => void run()} />}
    </View>
  );
  return { data, busy, run, active, status };
}

function confirm(title: string, message: string, action: string, onPress: () => void) {
  Alert.alert(title, message, [{ text: "Cancel", style: "cancel" }, { text: action, style: "destructive", onPress }]);
}

export function SharingHub({ onPending, onOpen, token, onConsumed }: {
  onPending: (count: number) => void;
  onOpen: (shareId: string) => void;
  token?: string;
  onConsumed: () => void;
}) {
  const { data, busy, run, status, active } = useSharing<Inbox>(sharingApi.inbox);
  const [joining, setJoining] = useState(!!token);
  useEffect(() => { if (data) onPending(data.invitations.length); }, [data, onPending]);
  const [input, setInput] = useState("");
  useEffect(() => {
    if (!token) return;
    setJoining(true);
    setInput(token);
    onConsumed();
  }, [token, onConsumed]);

  function accept(invitation: { id: string } | { token: string }) {
    void run(async () => {
      const result = await sharingApi.accept(invitation);
      if (active()) onOpen(result.shareId);
    });
  }

  const code = input.trim() ? parseInviteToken(input.trim()) : undefined;

  return (
    <View testID="sharing-hub" style={styles.stack}>
        <PanelButton text={joining ? "Hide link entry" : "Join with a link"} onPress={() => setJoining(!joining)} />
        {joining && <View style={styles.card}>
          <Text style={styles.body}>Only accept links from someone you trust. Members will see your profile name and shared poll results. Admins and travelers can see shared expenses.</Text>
          <TextInput testID="share-code" accessibilityLabel="Invitation link or code" autoCorrect={false} autoCapitalize="none"
            placeholder="Paste a link or code" placeholderTextColor={colors.textSecondary} style={styles.input}
            value={input} onChangeText={setInput} editable={!busy} />
          {!!input && !code && <Text style={styles.warning}>Enter a valid TripSee link or code.</Text>}
          <PanelButton primary text="Accept invitation" id="share-join" disabled={busy || !code} onPress={() => code && accept({ token: code })} />
        </View>}
        {status}
        {data && <>
          <Text accessibilityRole="header" style={styles.heading}>Invitations</Text>
          {!data.invitations.length && <Text style={styles.body}>No pending invitations.</Text>}
          {data.invitations.map((invite, i) => (
            <View key={invite.id} style={styles.card}>
              <Text style={styles.heading}>{invite.name}</Text>
              <Text style={styles.body}>{labels[invite.role]} · {expiry(invite.expiresAt)}</Text>
              <View style={styles.row}>
                <PanelButton primary id={`invitation-accept-${i + 1}`} text="Accept" label={`Accept invitation to ${invite.name}`}
                  disabled={busy} onPress={() => accept({ id: invite.id })} />
                <PanelButton id={`invitation-decline-${i + 1}`} text="Decline" label={`Decline invitation to ${invite.name}`}
                  disabled={busy} danger onPress={() => confirm("Decline invitation?", invite.name, "Decline",
                    () => void run(() => sharingApi.decline(invite.id)))} />
              </View>
            </View>
          ))}
          <Text accessibilityRole="header" style={styles.heading}>Shared with you</Text>
          {!data.trips.length && <Text style={styles.body}>Accept an invitation above or ask the trip owner for a link.</Text>}
          {data.trips.map((trip, i) => (
            <PanelButton key={trip.shareId} text={`${trip.name} · ${labels[trip.role]}`} id={`shared-trip-${i + 1}`}
              onPress={() => onOpen(trip.shareId)} />
          ))}
        </>}
        {data && <PanelButton text="Refresh" id="share-refresh" disabled={busy} onPress={() => void run()} />}
    </View>
  );
}

type PanelProps = { shareId: string; currentUserId: string; onLeave?: () => void };

export function AccessPanel(props: PanelProps) {
  return <AccessControls key={props.shareId} {...props} />;
}

function AccessControls({ shareId, currentUserId, onLeave }: PanelProps) {
  const load = useCallback(() => sharingApi.access(shareId), [shareId]);
  const { data, busy, run, status, active } = useSharing<Access>(load);
  const [email, setEmail] = useState("");
  const [chosenRole, setChosenRole] = useState<MemberRole>("follower");
  const [byLink, setByLink] = useState(false);
  const [webLink, setWebLink] = useState<{ id: string; url: string }>();
  const [left, setLeft] = useState(false);
  if (left) return <Text style={styles.body}>You left this trip.</Text>;
  if (!data) return status;

  const manager = data.role === "owner" || data.role === "admin";
  const available = roles.filter(role => data.role === "owner" || role !== "admin");
  const role = available.includes(chosenRole) ? chosenRole : "follower";
  const recipient = email.trim();
  const validEmail = inviteInput.safeParse({ email: recipient, role }).success;

  function invite() {
    void run(async () => {
      await sharingApi.invite(shareId, { email: recipient, role });
      if (active()) setEmail("");
      return "Invitation added to the account’s inbox.";
    });
  }

  function share() {
    void run(async () => {
      const link = await sharingApi.invite(shareId, { role });
      if (!active()) return;
      if (Platform.OS === "web") {
        setWebLink({ id: link.id, url: inviteLink(link.token) });
        return "Link ready. Copy it and share it privately.";
      }
      try {
        const result = await Share.share({ message: inviteLink(link.token) });
        if (result.action !== Share.dismissedAction) return "Link created. You can revoke it under Pending invitations.";
      } catch {
        // Don't leave a live invitation when the native share sheet fails to open.
      }
      if (!active()) return;
      await sharingApi.revoke(shareId, link.id);
      return "Sharing canceled. The unused link was revoked.";
    });
  }

  function leave() {
    confirm("Leave trip?", "You’ll lose unsaved edits and need another invitation to rejoin.", "Leave", () => void run(async () => {
      await sharingApi.remove(shareId, currentUserId);
      if (!active()) return;
      setLeft(true);
      onLeave?.();
    }));
  }

  return (
    <View style={styles.stack}>
      <Text accessibilityRole="header" style={styles.heading}>Trip access · {labels[data.role]}</Text>
      {status}
      {manager && (
        <Disclosure title="Invite someone" id="invite-options">
          <Text style={styles.body}>Members see dates, destinations, itinerary notes, names and shared polls.</Text>
          <Text style={styles.heading}>Choose access</Text>
          <View style={styles.row}>
            {available.map(option => (
              <PanelButton key={option} text={labels[option]} id={`share-role-${option}`} selected={role === option}
                disabled={busy} onPress={() => setChosenRole(option)} />
            ))}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {role === "follower" ? "Followers can read the plan and poll results. They can’t edit, vote or see expenses."
              : "Can edit unlocked plans, vote, create polls and manage their shared expenses. Deleting activities removes their private details."}
            {role === "admin" && " Admins can also lock the plan and manage travelers and followers."}
          </Text>
          <View style={styles.row}>
            <PanelButton text="Account email" selected={!byLink} onPress={() => setByLink(false)} disabled={busy} />
            <PanelButton text="Single-use link" id="invite-by-link" selected={byLink} onPress={() => setByLink(true)} disabled={busy} />
          </View>
          {byLink ? <>
            <Text style={styles.body}>Anyone with the link can join as {labels[role]} within seven days. Share privately.</Text>
            <PanelButton primary id="share-link" text="Share link" disabled={busy} onPress={share} />
            {webLink && data.invitations.some(invitation => invitation.id === webLink.id) && <>
              <TextInput testID="share-web-link" accessibilityLabel="TripSee invitation link"
                style={styles.input} value={webLink.url} editable={false} />
              <PanelButton id="copy-web-link" text="Copy link" disabled={busy} onPress={() => {
                const manual = () => Alert.alert("Copy the invitation link", "Select and copy the address shown above.");
                if (!navigator.clipboard) return manual();
                void navigator.clipboard.writeText(webLink.url).catch(manual);
              }} />
            </>}
          </> : <>
            <TextInput testID="share-email" accessibilityLabel="Existing account email" style={styles.input} placeholder="TripSee account email"
              keyboardType="email-address" autoCorrect={false} autoCapitalize="none" maxLength={254} editable={!busy}
              value={email} onChangeText={setEmail} placeholderTextColor={colors.textSecondary} />
            <Text style={styles.body}>Check the address. The invitation appears in TripSee for seven days.</Text>
            {!!recipient && !validEmail && <Text style={styles.warning}>Enter a valid email address.</Text>}
            <PanelButton primary id="share-invite" text="Send invitation" disabled={busy || !validEmail} onPress={invite} />
          </>}
        </Disclosure>
      )}
      {manager && data.invitations.length > 0 && (
        <Text accessibilityRole="header" style={styles.heading}>Pending invitations</Text>
      )}
      {manager && data.invitations.map((invitation, i) => (
        <View key={invitation.id} style={styles.card}>
          <Text style={styles.heading}>{invitation.recipient || "Single-use link"} · {labels[invitation.role]}</Text>
          <Text style={styles.body}>{expiry(invitation.expiresAt)}</Text>
          {available.includes(invitation.role) && (
            <PanelButton id={`share-revoke-${i + 1}`} text="Revoke" label={`Revoke invitation for ${invitation.recipient || "link " + (i + 1)}`}
              danger disabled={busy} onPress={() => confirm("Revoke invitation?", "This invitation will stop working.", "Revoke",
                () => void run(() => sharingApi.revoke(shareId, invitation.id)))} />
          )}
        </View>
      ))}
      <Text accessibilityRole="header" style={styles.heading}>Members</Text>
      {data.members.map((member, index) => {
        const self = member.userId === currentUserId;
        return (
          <View key={member.userId} style={[styles.card, styles.row]}>
            <Text style={[styles.heading, { flex: 1 }]}>{member.name}{self ? " (you)" : ""} · {labels[member.role]}</Text>
            {manager && !self && member.role !== "owner" && available.includes(member.role) && (
              <MemberActions id={`manage-member-${index + 1}`} name={member.name} role={member.role}
                shared available={available} disabled={busy}
                change={next => void run(() => sharingApi.changeRole(shareId, member.userId, next))}
                remove={() => void run(() => sharingApi.remove(shareId, member.userId))} />
            )}
          </View>
        );
      })}
      <PanelButton text="Refresh members" disabled={busy} onPress={() => void run()} />
      {data.role !== "owner" && <PanelButton id="share-leave" text="Leave trip" danger disabled={busy} onPress={leave} />}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  title: { flexShrink: 1, color: colors.textPrimary, fontSize: typography.h2, fontWeight: "800" },
  heading: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "700" },
  body: { color: colors.textSecondary, fontSize: typography.body },
  warning: { color: colors.warning, fontSize: typography.body },
  success: { color: colors.success, fontSize: typography.body },
  card: { gap: spacing.md, backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md },
  input: {
    color: colors.textPrimary, fontSize: typography.body, backgroundColor: colors.background,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.sm, minHeight: 48,
  },
});
