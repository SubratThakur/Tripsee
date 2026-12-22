import { usePullRefresh } from "../components/usePullRefresh";
import { Alert } from "../components/Alert";
import { MotionModal as Modal, useMotion } from "../theme/Motion";
import { AccessPanel, SharingHub } from "./Sharing";
import { GoogleLogin } from "./GoogleLogin";
import { AppleLogin, appleCancelled, authorizeApple } from "./AppleLogin";
import { sharingApi } from "../api/sharing";
import { Disclosure, PanelButton, SheetHeader } from "./PanelControls";
import { SharedTrip } from "./SharedTrip";
import { OfflineTrips } from "./OfflineTrips";
import { LaunchScreen } from "./LaunchScreen";
import { ReleaseLinks } from "./ReleaseLinks";
import { useStartup } from "../startup/useStartup";
import { DestinationEditor } from "./DestinationEditor";
import { LocationPicker } from "./LocationPicker";
import { durationFields, emptyRoute, routeFields, routeLabel, setDestinationPin } from "./destinationFields";
import { currency as tripCurrency, activityProgress, destinationsFor, itineraryLength, genderSchema, type Gender, phoneSchema, registerSchema, signupCodeSchema, loginSchema, passwordResetSchema, requestCodeSchema, profileSchema } from "@tripsee/shared";
import { API_CONFIG } from "../api/config";
import { ApiError } from "../api/client";
import { AccountSession, tripsApi } from "../api/tripsApi";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { removeStoredAccount, usePersistedAppState } from "../state/usePersistedAppState";
import { Preferences, Trip, UserProfile } from "../state/types";
import { colors, radius, shadow, spacing, typography } from "../theme/tokens";
import { Brand, Landing, Landscape, Welcome } from "./Welcome";
import { profileThumbnail, themeOf, TripTheme } from "../theme/coverImages";
import {
  CATEGORIES,
  ItineraryView,
  TripSection,
  WorkspaceNav,
  WorkspaceCatKey,
  WorkspaceTabKey,
} from "./TripWorkspace";
import { useSyncEngine } from "../sync/useSyncEngine";
import { AppNotification, buildNotifications, countUnread } from "./notifications";
import { DateField } from "./DateField";
import { deriveEndDate, formatShortDate } from "./dateUtils";

type AppScreen = "login" | "feed" | "trip-details" | "profile" | "notifications";

const TAB_BAR_HEIGHT = 68;

function useTabBarInsets() {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, spacing.md);
  return {
    bottomOffset,
  };
}

const categories: { id: string; label: string; theme?: TripTheme }[] = [
  { id: "all", label: "All" },
  { id: "beach", label: "Beaches", theme: "beach" },
  { id: "mountain", label: "Mountains", theme: "mountain" },
  { id: "city", label: "Cities", theme: "city" },
  { id: "nature", label: "Nature", theme: "nature" },
  { id: "desert", label: "Desert", theme: "desert" },
  { id: "road", label: "Road Trips", theme: "road" },
];

export function EndToEndFlowApp() {
  const { route, offlineNotice, register, invite, consumeInvite, choose, signIn, logout, retry, clearSaved } = useStartup();
  const motion = useMotion();
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    // Allow the OS motion preference to resolve while the startup checks run.
    if (introDone) return;
    const timer = setTimeout(() => setIntroDone(true), motion ? 850 : 100);
    return () => clearTimeout(timer);
  }, [motion, introDone]);

  if (route.kind === "checking") return <LaunchScreen status={API_CONFIG.enabled ? "Connecting to TripSee…" : "Getting ready…"} />;
  if (route.kind === "logout") return <LaunchScreen status="Signing out…" />;
  if (route.kind === "logoutFailed") {
    return <LaunchScreen problem="Couldn’t finish signing out" status="Your sign-in is still saved on this device. Try again to remove it." retry={clearSaved} />;
  }
  if (route.kind === "offline" || route.kind === "unavailable") {
    return <OfflineTrips offline={route.kind === "offline"} retry={retry} logout={clearSaved} />;
  }
  if (route.kind === "storage") return <LaunchScreen problem="Can’t access your saved sign-in" status="Try again or log out to sign in with your email." retry={retry} logout={clearSaved} />;
  if (route.kind === "welcome" || route.kind === "login") {
    if (!introDone) return <LaunchScreen status="Getting ready…" />;
    if (route.kind === "welcome" && !invite) return <Landing onChoose={choose} />;
    return <AccountLogin initialCreate={register} invited={!!invite} onSuccess={signIn}
      expired={route.kind === "login" && !!route.expired} />;
  }

  const session = route.kind === "ready" ? route.session : undefined;
  return <TripApp offlineNotice={offlineNotice} key={session?.userId} session={session} introDone={introDone} invite={invite}
    onConsumed={consumeInvite} onLogout={logout}
    onAccountDeleted={session ? async () => {
      await clearSaved();
      await removeStoredAccount(session.userId);
    } : undefined} />;
}

function TripApp({ offlineNotice, session, onLogout, onAccountDeleted, invite, onConsumed, introDone }: {
  offlineNotice: string; session?: AccountSession; onLogout: () => void; onAccountDeleted?: () => Promise<void>; invite?: string; onConsumed: () => void; introDone: boolean;
}) {
  const [sharing, setSharing] = useState<string>();
  const [sharedActive, setSharedActive] = useState(false);
  const [pendingInvites, setPendingInvites] = useState(0);
  const { state, actions, isHydrated, storageError, retryHydration } = usePersistedAppState(session);
  const [screen, setScreen] = useState<AppScreen>(session ? "feed" : "login");
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [feedFilters, setFeedFilters] = useState({ query: "", category: "all" });
  const [profileOrigin, setProfileOrigin] = useState<"feed" | "notifications">("feed");
  const [detailsOrigin, setDetailsOrigin] = useState<AppScreen>("feed");
  const [showCreateTripModal, setShowCreateTripModal] = useState(false);

  useEffect(() => {
    if (invite) {
      setSharedActive(true);
      setSharing(undefined);
      setShowCreateTripModal(false);
      setScreen("notifications");
    }
  }, [invite]);
  const showingAlerts = screen === "notifications" && !sharing;
  useEffect(() => {
    if (!session || showingAlerts) return;
    let active = true;
    const update = () => void sharingApi.inbox().then(inbox => {
      if (active) setPendingInvites(inbox.invitations.length);
    }).catch(() => {});
    update();
    return () => { active = false; };
  }, [session, showingAlerts]);

  const sync = useSyncEngine({ state, actions });

  const selectedTrip = useMemo(
    () => state.trips.find((trip) => trip.id === selectedTripId),
    [selectedTripId, state.trips]
  );

  const currentUserName = state.user?.fullName ?? "You";
  const notifications = useMemo(
    () => buildNotifications(state.trips, currentUserName),
    [state.trips, currentUserName]
  );
  const unreadCount = countUnread(notifications, state.notificationsSeenAt);

  // Refresh on navigation. Outbox changes save independently.
  const syncNow = sync.syncNow;
  const signedIn = !!state.user;
  useEffect(() => {
    if (!isHydrated || !signedIn || sharing) return;
    syncNow("screen-change");
  }, [screen, selectedTripId, isHydrated, signedIn, sharing, syncNow]);

  function openTrip(tripId: string, origin: AppScreen) {
    setSelectedTripId(tripId);
    setDetailsOrigin(origin);
    setScreen("trip-details");
  }

  if (!isHydrated || !introDone) {
    return <LaunchScreen status={storageError ? "Check your device storage and try again." : "Getting your trips ready…"}
      problem={storageError} retry={storageError ? retryHydration : undefined}
      logout={storageError && session ? onLogout : undefined} />;
  }

  if (!state.user || screen === "login") {
    return (
      <LoginScreen
        initialName={state.user?.fullName}
        onSubmit={(user) => {
          actions.saveUser(user);
          setScreen("feed");
        }}
      />
    );
  }

  if (session && sharing) {
    return <SharedTrip shareId={sharing} currentUserId={session.userId} onBack={() => setSharing(undefined)} />;
  }

  if (session && !showingAlerts && !state.trips.length && !sync.hasPulled) {
    if (sync.status === "error") {
      return <LaunchScreen problem="Couldn’t load your trips" status={sync.lastError ?? "Try again in a moment."}
        retry={() => syncNow("manual")} logout={onLogout} />;
    }
    return <LaunchScreen status="Finding your trips…" />;
  }

  return (
    <View style={styles.appRoot}>
      {screen === "feed" ? (
        <TripsFeedScreen
          offlineNotice={offlineNotice}
          onCreateTrip={() => setShowCreateTripModal(true)}
          trips={state.trips}
          currentUser={currentUserName}
          warning={storageError ?? sync.lastError}
          pendingSync={sync.pendingCount > 0}
          autoRefreshing={sync.foregroundRefreshing}
          filters={feedFilters}
          setFilters={setFeedFilters}
          onOpenTrip={(tripId) => openTrip(tripId, "feed")}
          onLike={actions.toggleTripLike}
          onRefresh={sync.refresh}
          onOpenProfile={() => { setProfileOrigin("feed"); setScreen("profile"); }}
        />
      ) : null}

      {screen === "notifications" ? (
        <NotificationsScreen
          sharedActive={sharedActive}
          selectShared={setSharedActive}
          pendingInvites={pendingInvites}
          sharing={session && <SharingHub token={invite} onConsumed={onConsumed} onOpen={setSharing} onPending={setPendingInvites} />}
          notifications={notifications}
          currentUser={currentUserName}
          seenAt={state.notificationsSeenAt}
          pendingSync={sync.pendingCount > 0}
          onOpenTrip={(tripId) => openTrip(tripId, "notifications")}
          onOpenProfile={() => { setProfileOrigin("notifications"); setScreen("profile"); }}
          onMarkSeen={actions.markNotificationsSeen}
        />
      ) : null}

      {screen === "profile" ? (
        <ProfileScreen
          user={state.user}
          trips={state.trips}
          preferences={state.preferences}
          onBack={() => setScreen(profileOrigin)}
          onOpenTrip={(tripId) => openTrip(tripId, "profile")}
          onSaveUser={actions.saveUser}
          onUpdatePreferences={actions.updatePreferences}
          onLogout={session ? onLogout : () => setScreen("login")}
          onAccountDeleted={onAccountDeleted}
          onCreateTrip={() => setShowCreateTripModal(true)}
        />
      ) : null}

      {screen === "trip-details" && selectedTrip ? (
        <TripDetailsScreen
          key={selectedTrip.id}
          currentUserId={session?.userId}
          trip={selectedTrip}
          currentUser={currentUserName}
          actions={actions}
          pendingChanges={state.outbox.some(item => item.entity === "trip" && item.entityId === selectedTrip.id)}
          onSync={() => syncNow("manual")}
          onRefresh={session ? sync.refresh : undefined}
          onBack={() => setScreen(detailsOrigin)}
        />
      ) : null}

      {screen === "trip-details" && !selectedTrip ? (
        <View style={styles.centered}>
          <Text style={styles.loadingText}>Trip not found.</Text>
          <PrimaryButton label="Back to trips" onPress={() => setScreen("feed")} />
        </View>
      ) : null}

      {screen !== "trip-details" ? (
        <TabBar
          activeScreen={screen}
          unreadCount={unreadCount + pendingInvites}
          onFeed={() => setScreen("feed")}
          onAddTrip={() => setShowCreateTripModal(true)}
          onNotifications={() => setScreen("notifications")}
        />
      ) : null}

      <CreateTripModal
        visible={showCreateTripModal}
        onClose={() => setShowCreateTripModal(false)}
        onCreate={(trip) => {
          actions.addTrip({
            ...trip,
            createdBy: currentUserName,
            createdAt: new Date().toISOString(),
            likedBy: [],
            comments: [],
          });
          setShowCreateTripModal(false);
          setFeedFilters({ query: "", category: "all" });
          setScreen("feed");
        }}
      />
    </View>
  );
}

/* ----------------------------- Login ----------------------------- */

function GenderField({ value, choose }: { value?: Gender; choose: (gender: Gender) => void }) {
  return <View style={styles.fieldWrap}>
    <Text style={styles.fieldLabel}>Gender</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
      {genderSchema.options.map((gender, i) => <PanelButton key={gender} id={"auth-gender-" + i}
        selected={gender === value} text={gender} onPress={() => choose(gender)} />)}
    </View>
  </View>;
}

function AccountLogin({ onSuccess, initialCreate, invited, expired }: {
  initialCreate: boolean; invited: boolean; expired: boolean; onSuccess: (account: AccountSession) => Promise<void>;
}) {
  const [recovering, setRecovering] = useState(false);
  const [notice, setNotice] = useState("");
  const [gender, setGender] = useState<Gender>();
  const [phone, setPhone] = useState("");
  const [creating, setCreating] = useState(initialCreate);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!resendAt) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSeconds(left);
      if (!left) setResendAt(0);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  async function submit(resend = false) {
    if (busy) return;
    const credentials = { email: email.trim(), password };
    const checked = creating
      ? registerSchema.safeParse({ ...credentials, fullName: fullName.trim(), gender, phone })
      : loginSchema.safeParse(credentials);
    if (!checked.success) {
      const field = checked.error.issues[0]?.path[0];
      setError(field === "fullName" ? "Enter your name using up to 100 characters."
        : field === "phone" ? "Enter a phone number with 7–15 digits."
        : field === "gender" ? "Choose a gender or select Prefer not to say."
        : field === "email" ? "Enter an email address like name@example.com."
        : "Use a password with 12–128 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (creating && gender) {
        if (!verifying || resend) {
          await tripsApi.requestSignupCode(credentials.email);
          setCode("");
          setResendAt(Date.now() + 60_000);
          setVerifying(true);
          return;
        }
        if (!signupCodeSchema.safeParse(code).success) return setError("Enter all six digits.");
        await onSuccess(await tripsApi.register(credentials.email, password, fullName.trim(), gender, phone, code));
      } else {
        await onSuccess(await tripsApi.login(credentials.email, password));
      }
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : 0;
      setError(status === 400 && verifying ? "That code is incorrect or expired. Try again or request a new code."
        : status === 503 && creating ? "Verification email is unavailable. Try again later or sign in with Google."
        : status === 401 ? "Email or password is incorrect."
        : status === 409 ? "Email already registered. Sign in instead."
        : status === 429 ? "Too many attempts. Try again later."
        : "Couldn’t connect. Check your network and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (recovering) return <PasswordRecovery initialEmail={email} onBack={(resetEmail) => {
    if (resetEmail) {
      setEmail(resetEmail);
      setNotice("Password updated. Sign in with the new password.");
    }
    setRecovering(false);
  }} />;

  if (verifying) return (
    <Welcome compact>
      <View style={styles.authCard}>
        <Text accessibilityRole="header" style={styles.authCardTitle}>Check your email</Text>
        <Text style={styles.authCardSub}>Enter the six-digit code sent to {email.trim()}. It expires in 10 minutes.</Text>
        <TextInput testID="signup-code" accessibilityLabel="Six-digit email verification code"
          keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code"
          autoFocus editable={!busy} value={code} onChangeText={text => setCode(text.replace(/[^0-9]/g, "").slice(0, 6))}
          placeholder="000000" placeholderTextColor={colors.textTertiary} style={styles.signupCode} />
        {!!error && <Text accessibilityRole="alert" style={styles.warning}>{error}</Text>}
        <Pressable accessibilityRole="button" testID="signup-verify" disabled={busy || code.length !== 6}
          accessibilityState={{ busy, disabled: busy || code.length !== 6 }} onPress={() => submit()}
          style={({ pressed }) => [styles.primaryButton, (pressed || busy || code.length !== 6) && styles.pressed]}>
          {busy ? <ActivityIndicator color={colors.onImage} /> : <Text style={styles.primaryButtonText}>Verify and create account</Text>}
        </Pressable>
        <PanelButton id="signup-resend" text={seconds ? "Resend code in " + seconds + "s" : "Resend code"}
          disabled={busy || seconds > 0} onPress={() => submit(true)} />
        <Pressable accessibilityRole="button" testID="signup-edit" disabled={busy} style={styles.authSwitch}
          onPress={() => { setVerifying(false); setCode(""); setError(""); }}>
          <Text style={styles.switchText}>Edit email or signup details</Text>
        </Pressable>
      </View>
    </Welcome>
  );

  return (
    <Welcome compact>
      <View style={styles.authCard}>
        {expired && !creating && <Text style={styles.authCardSub}>Your session expired. Sign in again to continue.</Text>}
        {invited && <Text style={styles.authCardSub}>Sign in or create an account to open your trip invitation.</Text>}
        <Text accessibilityRole="header" style={styles.authCardTitle}>{creating ? "Create your account" : "Welcome back"}</Text>
        {creating && <InputField testID="auth-name" label="Full name" value={fullName} onChangeText={setFullName} placeholder="Alex Rivera" />}
        <InputField testID="auth-email" label="Email" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="alex@example.com" />
        {creating && <>
          <InputField testID="auth-phone" label="Phone number" keyboardType="phone-pad" value={phone}
            onChangeText={setPhone} placeholder="+91 98765 43210" />
          <GenderField value={gender} choose={setGender} />
          <Text style={styles.authCardSub}>Your phone number and gender are private.</Text>
        </>}
        <InputField key={creating ? "signup" : "login"} testID="auth-password" label="Password" secureTextEntry value={password} onChangeText={setPassword} placeholder={creating ? "12–128 characters" : "Enter your password"} />
        {!!notice && !error && <Text accessibilityLiveRegion="polite" style={styles.authCardSub}>{notice}</Text>}
        {error ? <Text accessibilityRole="alert" style={styles.warning}>{error}</Text> : null}
        <Pressable testID="auth-submit" accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} style={({ pressed }) => [styles.primaryButton, (pressed || busy) && styles.pressed]} onPress={() => submit()}>
          {busy ? <ActivityIndicator color={colors.onImage} /> : <Text style={styles.primaryButtonText}>{creating ? "Send verification code" : "Sign in"}</Text>}
        </Pressable>
        {!creating && <PanelButton id="auth-forgot" text="Forgot password?" disabled={busy} onPress={() => {
          setNotice(""); setError(""); setPassword(""); setRecovering(true);
        }} />}
        <AppleLogin busy={busy} setBusy={setBusy} onSuccess={onSuccess} onError={setError} />
        <GoogleLogin busy={busy} setBusy={setBusy} onSuccess={onSuccess} onError={setError} />
        <Pressable testID="auth-switch" accessibilityRole="button" disabled={busy} style={({ pressed }) => [styles.authSwitch, pressed && styles.pressed]} onPress={() => {
          setCreating(!creating);
          setPassword("");
          setError("");
        }}>
          <Text style={styles.switchText}>{creating ? "Already registered? Sign in" : "New to TripSee? Create account"}</Text>
        </Pressable>
      </View>
    </Welcome>
  );
}

function PasswordRecovery({ initialEmail, onBack }: {
  initialEmail: string; onBack: (resetEmail?: string) => void;
}) {
  const [email, setEmail] = useState(initialEmail.trim());
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(send: boolean) {
    if (busy) return;
    setError("");
    const address = email.trim();
    if (!requestCodeSchema.safeParse({ email: address }).success) return setError("Enter a valid email address.");
    if (!send && !passwordResetSchema.safeParse({ email: address, password, code }).success) {
      return setError("Enter a six-digit code and a password with 12–128 characters.");
    }
    setBusy(true);
    try {
      if (send) {
        await tripsApi.requestRecoveryCode(address);
        setCode(""); setCodeSent(true);
      } else {
        await tripsApi.resetPassword(address, password, code);
        onBack(address);
      }
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : 0;
      setError(status === 400 ? "That code is incorrect or expired." : status === 429
        ? "Too many attempts. Please wait and try again." : "Password recovery is temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  }

  return <Welcome compact>
    <View style={styles.authCard}>
      <Text accessibilityRole="header" style={styles.authCardTitle}>Reset password</Text>
      {codeSent ? <>
        <Text style={styles.authCardSub}>If {email} uses a TripSee password, a code will arrive by email. It expires in 10 minutes.</Text>
        <TextInput
          testID="recovery-code" accessibilityLabel="Six-digit recovery code" textContentType="oneTimeCode"
          keyboardType="number-pad" maxLength={6} placeholder="000000" placeholderTextColor={colors.textTertiary}
          editable={!busy} value={code} onChangeText={value => setCode(value.replace(/[^0-9]/g, ""))}
          style={styles.signupCode} />
        <InputField testID="recovery-password" label="New password" value={password} onChangeText={setPassword}
          placeholder="12–128 characters" secureTextEntry />
      </> : <InputField testID="recovery-email" label="Email" value={email} onChangeText={setEmail}
        placeholder="alex@example.com" keyboardType="email-address" />}
      {!!error && <Text accessibilityRole="alert" style={styles.warning}>{error}</Text>}
      <PanelButton id="recovery-submit" primary disabled={busy}
        text={busy ? "Please wait…" : codeSent ? "Update password" : "Send recovery code"}
        onPress={() => void submit(!codeSent)} />
      {codeSent && <PanelButton id="recovery-resend" disabled={busy} text="Request a new code" onPress={() => void submit(true)} />}
      <PanelButton id="recovery-back" disabled={busy} text="Back to sign in" onPress={() => onBack()} />
    </View>
  </Welcome>;
}

function LoginScreen({ initialName, onSubmit }: {
  initialName?: string;
  onSubmit: (user: { fullName: string; authMode: "demo" }) => void;
}) {
  const [fullName, setFullName] = useState(initialName ?? "");
  return (
    <Welcome>
      <Text style={styles.demoHint}>{Platform.OS === "web"
        ? "Web beta · Try sample trips and keep your edits in this browser."
        : "Demo mode · Trips stay on this device."}</Text>
      <InputField label="Your name (optional)" value={fullName} onChangeText={setFullName} placeholder="Traveler" />
      <PrimaryButton label="Explore demo trips" onPress={() =>
        onSubmit({ fullName: fullName.trim() || "Traveler", authMode: "demo" })} />
    </Welcome>
  );
}

/* ----------------------------- Feed ----------------------------- */

function TripsFeedScreen({
  offlineNotice,
  onCreateTrip,
  trips,
  currentUser,
  warning,
  pendingSync,
  autoRefreshing,
  onOpenTrip,
  onLike,
  filters,
  setFilters,
  onRefresh,
  onOpenProfile,
}: {
  offlineNotice: string;
  onCreateTrip: () => void;
  trips: Trip[];
  currentUser: string;
  warning?: string | null;
  pendingSync: boolean;
  autoRefreshing: boolean;
  filters: { query: string; category: string };
  setFilters: (filters: { query: string; category: string }) => void;
  onOpenTrip: (tripId: string) => void;
  onLike: (tripId: string) => void;
  onRefresh: () => Promise<void>;
  onOpenProfile: () => void;
}) {
  const { query, category: activeCategory } = filters;
  const pull = usePullRefresh(API_CONFIG.enabled ? onRefresh : undefined, autoRefreshing);
  const [showFilters, setShowFilters] = useState(false);
  const filtering = !!query.trim() || activeCategory !== "all";
  function clearFilters() {
    setFilters({ category: "all", query: "" });
  }

  const filteredTrips = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q && activeCategory === "all") return trips;
    return trips.filter((trip) => {
      const stops = destinationsFor(trip);
      const matchesCategory = activeCategory === "all" || stops.some(stop => themeOf(stop.name) === activeCategory);
      const matchesQuery =
        q.length === 0 ||
        trip.name.toLowerCase().includes(q) ||
        stops.some(stop => stop.name.toLowerCase().includes(q)) ||
        (trip.tripType?.toLowerCase().includes(q) ?? false);
      return matchesCategory && matchesQuery;
    });
  }, [trips, activeCategory, query]);

  return (
    <SafeAreaView style={styles.screenSafe} edges={["top", "left", "right"]}>
      <View style={styles.feedHeaderBar}
        testID={API_CONFIG.enabled && !warning && !pendingSync && !autoRefreshing ? "changes-saved" : undefined}>
        <Brand compact />
        <Pressable testID="open-profile" accessibilityRole="button" accessibilityLabel="Open profile"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} onPress={onOpenProfile}>
          <Avatar name={currentUser} size={40} />
          {pendingSync && <View style={styles.headerSyncDot} />}
        </Pressable>
      </View>
      <FlatList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={filteredTrips}
        keyExtractor={trip => trip.id}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        renderItem={({ item }) => (
          <TripCard trip={item} currentUser={currentUser} onOpen={onOpenTrip} onLike={onLike} />
        )}
        contentContainerStyle={[
          styles.feedContent,
          { paddingBottom: spacing.xl },
        ]}
        showsVerticalScrollIndicator={false}
        {...pull.scrollProps}
        ListFooterComponent={API_CONFIG.enabled && Platform.OS === "web" ? (
          <Pressable testID="refresh-trips" accessibilityRole="button" accessibilityLabel="Refresh trips"
            accessibilityState={{ busy: pull.refreshing, disabled: pull.refreshing }} disabled={pull.refreshing}
            style={[styles.iconButton, { alignSelf: "center", paddingHorizontal: spacing.lg }]} onPress={pull.refresh}>
            <Text style={styles.refreshLink}>{pull.refreshing ? "Refreshing…" : "Refresh trips"}</Text>
          </Pressable>
        ) : undefined}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, marginBottom: spacing.md }}>
            {!API_CONFIG.enabled && <Text accessibilityRole="header" style={styles.feedTitle}>Explore trips</Text>}
            {API_CONFIG.enabled && (warning || pendingSync) && <View style={styles.syncRow}>
              <Ionicons name={warning ? "alert-circle-outline" : "cloud-upload-outline"} size={17} color={colors.warning} />
              <Text style={styles.feedSubtitle} testID={warning ? "sync-warning" : "changes-pending"} accessibilityLiveRegion="polite">
                {warning ? "Sync needs attention" : "Waiting to sync"}
              </Text>
            </View>}
            {!!offlineNotice && <Text testID="offline-status" accessibilityLiveRegion="polite" style={styles.feedSubtitle}>{offlineNotice}</Text>}
            {warning && <Text accessibilityRole="alert" style={styles.warning}>{warning}</Text>}
            {trips.length > 0 && <View style={styles.searchBar}>
              <Ionicons name="search" size={20} color={colors.textSecondary} />
              <TextInput testID="trip-search" accessibilityLabel="Search trips and destinations" style={styles.searchInput}
                value={query} onChangeText={value => setFilters({ ...filters, query: value })} placeholder="Search trips and destinations"
                placeholderTextColor={colors.textTertiary} returnKeyType="search" />
              {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Clear search"
                onPress={() => setFilters({ ...filters, query: "" })} style={styles.iconButton}>
                <Ionicons name="close-circle" size={21} color={colors.textSecondary} />
              </Pressable>}
              <Pressable testID="trip-filters" accessibilityRole="button" accessibilityLabel="Filter trips"
                accessibilityState={{ expanded: showFilters, selected: activeCategory !== "all" }}
                style={styles.iconButton} onPress={() => setShowFilters(value => !value)}>
                <Ionicons name="options-outline" size={23} color={activeCategory === "all" ? colors.textSecondary : colors.mint} />
              </Pressable>
            </View>}
            {trips.length > 0 && showFilters &&
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
              style={styles.chipScroller}
            >
              {categories.map((cat) => {
                const active = cat.id === activeCategory;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setFilters({ ...filters, category: cat.id })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>}
            {!showFilters && activeCategory !== "all" && (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear category filter" onPress={() => setFilters({ ...filters, category: "all" })}
                style={[styles.chip, { alignSelf: "flex-start" }]}>
                <Text style={styles.chipText}>{categories.find(c => c.id === activeCategory)?.label}  ×</Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          filtering ? (
            <View style={styles.emptyCard}>
              <Ionicons name="search-outline" size={34} color={colors.mint} />
              <Text accessibilityRole="header" style={styles.emptyTitle}>No matching trips</Text>
              <Text style={styles.emptyState}>Try another destination or clear your filters.</Text>
              <PrimaryButton label="Clear filters" onPress={clearFilters} />
            </View>
          ) : (
            <View testID="first-trip-setup">
              <View style={styles.emptyScene}><Landscape /></View>
              <View style={styles.firstTripCopy}>
                <Text accessibilityRole="header" style={styles.firstTripTitle}>Where to first?</Text>
                <Text style={styles.firstTripHint}>Pick a destination and give your trip a name. Dates and travel plans can come later.</Text>
                <PrimaryButton label="Plan your first trip" onPress={onCreateTrip} />
              </View>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

function CoverStats({ trip }: { trip: Trip }) {
  const destinations = destinationsFor(trip).length;
  const days = trip.totalDays ?? itineraryLength(trip);
  const { travelers } = trip;
  const label = [
    destinations === 1 ? "1 destination" : `${destinations} destinations`,
    days === 1 ? "1 day" : `${days} days`,
    travelers === 1 ? "1 traveler" : `${travelers} travelers`,
  ].join(", ");

  return (
    <View testID="trip-cover-stats" accessible accessibilityLabel={label} style={styles.coverStats}>
      <View style={styles.coverStat}>
        <Ionicons name="location-outline" size={19} color={colors.onImage} />
        <Text style={styles.coverCount}>{destinations}</Text>
      </View>
      <View style={styles.coverStat}>
        <Ionicons name="calendar-outline" size={18} color={colors.onImage} />
        <Text style={styles.coverCount}>{days}</Text>
      </View>
      <View style={styles.coverStat}>
        <Ionicons name="people-outline" size={20} color={colors.onImage} />
        <Text style={styles.coverCount}>{travelers}</Text>
      </View>
    </View>
  );
}

function tripLabels(trip: Trip) {
  const days = trip.totalDays ?? (trip.activities.length ? itineraryLength(trip) : undefined);
  const duration = days ? days + (days === 1 ? " day" : " days") : "Flexible dates";
  const travelers = trip.travelers + (trip.travelers === 1 ? " traveler" : " travelers");
  return { duration, travelers };
}

function TripCard({
  trip,
  currentUser,
  onOpen,
  onLike,
}: {
  trip: Trip;
  currentUser: string;
  onOpen: (tripId: string) => void;
  onLike: (tripId: string) => void;
}) {
  const liked = trip.likedBy.includes(currentUser);
  const { visited, total, pending } = activityProgress(trip.activities);
  const progress = total ? `${visited}/${total} activities visited · ${pending} pending` : undefined;
  const { duration, travelers } = tripLabels(trip);
  return (
    <View style={styles.tripCard}>
      <Pressable accessibilityRole="button" accessibilityLabel={trip.name}
        accessibilityValue={{ text: [routeLabel(trip), duration, travelers, progress].filter(Boolean).join(", ") }}
        accessibilityHint="Opens trip details" style={({ pressed }) => pressed && styles.pressed} onPress={() => onOpen(trip.id)}>
        <ImageBackground defaultSource={require("../../assets/dusk.png")} source={trip.coverImage ? { uri: trip.coverImage } : require("../../assets/dusk.png")} style={styles.tripCover}>
          <View style={styles.pill}>
            <Text style={styles.pillText}>{trip.visibility === "public" ? "Public" : "Private"}</Text>
          </View>
          <View style={styles.tripCoverBottom}>
            <Text style={styles.tripName} numberOfLines={2}>{trip.name}</Text>
            <Text style={styles.tripDestination} numberOfLines={2}>{routeLabel(trip)}</Text>
          </View>
        </ImageBackground>
        <View style={styles.tripBody}>
          <View style={styles.tripFooterRow}>
            <Ionicons name="calendar-outline" size={16} color={colors.mint} />
            <Text style={styles.byText}>{[trip.startDate && formatShortDate(trip.startDate), duration, travelers].filter(Boolean).join(" · ")}</Text>
            <Ionicons name="chevron-forward" size={17} color={colors.textSecondary} />
          </View>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={"Like " + trip.name} accessibilityState={{ selected: liked }}
        style={({ pressed }) => [styles.cardLike, liked && styles.heartBtnActive, pressed && styles.pressed]}
        onPress={() => onLike(trip.id)}>
        <Ionicons name={liked ? "heart" : "heart-outline"} size={22} color={liked ? colors.like : colors.onImage} />
        {!!trip.likedBy.length && <Text style={styles.pillText}>{trip.likedBy.length}</Text>}
      </Pressable>
    </View>
  );
}

/* ------------------------- Trip Details ------------------------- */

function TripDetailsScreen({
  currentUserId,
  trip: syncedTrip,
  currentUser,
  actions,
  pendingChanges,
  onSync,
  onRefresh,
  onBack,
}: {
  currentUserId?: string;
  trip: Trip;
  currentUser: string;
  actions: ReturnType<typeof usePersistedAppState>["actions"];
  pendingChanges: boolean;
  onSync: () => void;
  onRefresh?: () => Promise<void>;
  onBack: () => void;
}) {
  const [lockResult, setLockResult] = useState<{ locked: boolean; revision: number }>();
  const [lockBusy, setLockBusy] = useState(false);
  const trip = lockResult && lockResult.revision > (syncedTrip.revision ?? 0)
    ? { ...syncedTrip, itineraryLocked: lockResult.locked }
    : syncedTrip;
  const awaitingUnlockedPlan = trip !== syncedTrip && !trip.itineraryLocked;
  const hasLiked = trip.likedBy.includes(currentUser);
  const { bottomOffset } = useTabBarInsets();

  const myMember = trip.members.find((m) => m.name === currentUser);
  const myRole = myMember?.role ?? (trip.createdBy === currentUser ? "admin" : null);
  const isCoreMember = API_CONFIG.enabled || myRole === "admin" || myRole === "traveler";
  const isFollowing = myRole === "follower";

  const [cat, setCat] = useState<WorkspaceCatKey>("overview");
  const [section, setSection] = useState<WorkspaceTabKey>("overview");
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const canManage = API_CONFIG.enabled || myRole === "admin";
  const motion = useMotion();
  const isPlanOrMap = cat === "itinerary" || cat === "map";
  const [refreshVersion, setRefreshVersion] = useState(0);
  async function refreshTrip() {
    if (!onRefresh) return;
    setRefreshVersion(version => version + 1);
    await onRefresh();
  }
  const pull = usePullRefresh(onRefresh ? refreshTrip : undefined);

  async function toggleLock() {
    if (!trip.shareId || lockBusy) return;
    if (pendingChanges) {
      onSync();
      Alert.alert("Syncing your trip", "Try changing the itinerary lock after your edits sync.");
      return;
    }
    setLockBusy(true);
    try {
      const { locked, revision } = await sharingApi.setItineraryLock(trip.shareId, !trip.itineraryLocked);
      setLockResult({ locked, revision });
      onSync();
    } catch (error) {
      Alert.alert("Couldn’t change the itinerary lock", error instanceof ApiError && error.status === 403
        ? "Only the trip owner and admins can change the lock." : "Check your connection and try again.");
    } finally {
      setLockBusy(false);
    }
  }

  function selectCat(next: WorkspaceCatKey) {
    if (motion) LayoutAnimation.configureNext(LayoutAnimation.create(240, "easeInEaseOut", "opacity"));
    const c = CATEGORIES.find((x) => x.key === next) ?? CATEGORIES[0];
    setCat(next);
    setSection(c.sections[0].key);
  }

  const actionButtons = (
    <View style={styles.heroActionsRight}>
      {onRefresh && Platform.OS === "web" && <Pressable testID="refresh-trip"
        accessibilityRole="button" accessibilityLabel="Refresh trip" disabled={pull.refreshing}
        accessibilityState={{ busy: pull.refreshing }} style={styles.circleBtn} onPress={pull.refresh}>
        <Ionicons name="refresh" size={22} color={colors.onImage} />
      </Pressable>}
      {cat === "overview" && isCoreMember && (
        <Pressable accessibilityRole="button" accessibilityLabel="Change cover" style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
          onPress={() => setCoverPickerOpen(true)}>
          <Ionicons name="camera-outline" size={22} color={colors.onImage} />
        </Pressable>
      )}
      {!isCoreMember ? (
        <Pressable
          style={[styles.followPill, isFollowing && styles.followPillActive]}
          onPress={() =>
            isFollowing && myMember
              ? actions.removeMember(trip.id, myMember.id)
              : actions.addMember(trip.id, { name: currentUser, role: "follower", invitedVia: "link" })
          }
          hitSlop={8}
        >
          <Ionicons name={isFollowing ? "checkmark" : "add"} size={16} color={isFollowing ? colors.mint : colors.onImage} />
          <Text style={[styles.followPillText, isFollowing && { color: colors.mint }]}>
            {isFollowing ? "Following" : "Follow"}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button" accessibilityLabel="Like trip" accessibilityState={{ selected: hasLiked }}
        style={[styles.circleBtn, hasLiked && styles.heartBtnActive]}
        onPress={() => actions.toggleTripLike(trip.id)}
      >
        <Ionicons name={hasLiked ? "heart" : "heart-outline"} size={22} color={hasLiked ? colors.like : colors.onImage} />
      </Pressable>
      {canManage && (
        <Pressable testID="trip-settings" accessibilityRole="button" accessibilityLabel="Trip settings"
          style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]} onPress={() => setSettingsOpen(true)}>
          <Ionicons name="settings-outline" size={22} color={colors.onImage} />
        </Pressable>
      )}
    </View>
  );

  const showCover = cat === "overview";
  const settings = settingsOpen && (
    <TripSettings trip={trip} actions={actions} onBack={onBack} onClose={() => setSettingsOpen(false)}
      onToggleLock={currentUserId && trip.shareId ? toggleLock : undefined} lockBusy={lockBusy || awaitingUnlockedPlan} />
  );

  // Shared no-cover header used by Itinerary & Group: back + actions, title, category nav.
  const navHeader = (
    <View style={styles.itinHeader}>
      <SafeAreaView edges={["top", "left", "right"]} style={styles.itinHeaderSafe}>
        <View style={styles.heroTopRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.circleBtnSolid} onPress={onBack}>
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.itinTitle} numberOfLines={2}>{trip.name}</Text>
          {actionButtons}
        </View>
        <WorkspaceNav cat={cat} section={section} onSelectCat={selectCat} onSelectSection={setSection} />
      </SafeAreaView>
    </View>
  );

  if (isPlanOrMap) {
    return (
      <View style={styles.detailsRoot}>
        {navHeader}
        <ItineraryView
          showMap={cat === "map"}
          onRefresh={onRefresh ? pull.refresh : undefined}
          trip={trip}
          actions={actions}
          canEdit={isCoreMember}
          lockBusy={lockBusy || awaitingUnlockedPlan}
          bottomPadding={bottomOffset + spacing.xl}
        />
        {settings}
      </View>
    );
  }

  return (
    <View style={styles.detailsRoot}>
      <KeyboardAvoidingView
        style={styles.detailsRoot}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
      <ScrollView
        {...pull.scrollProps}
        contentContainerStyle={[styles.detailsScroll, { paddingBottom: bottomOffset + spacing.xl }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {showCover ? (
          <ImageBackground defaultSource={require("../../assets/dusk.png")} source={trip.coverImage ? { uri: trip.coverImage } : require("../../assets/dusk.png")} style={styles.hero} imageStyle={styles.heroImg}>
            <View pointerEvents="none" style={styles.scrimBottom} />
            <SafeAreaView style={styles.heroSafe} edges={["top", "left", "right"]}>
              <View style={styles.heroTopRow}>
                <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.circleBtn} onPress={onBack}>
                  <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
                </Pressable>
                {actionButtons}
              </View>
              <View style={styles.heroBottom}>
                <View style={styles.coverStat}>
                  <Ionicons name={trip.visibility === "public" ? "globe-outline" : "lock-closed-outline"} size={14} color={colors.onImage} />
                  <Text style={styles.pillText}>{trip.visibility === "public" ? "Public trip" : "Private trip"}</Text>
                </View>
                <Text accessibilityRole="header" style={styles.heroTitle}>{trip.name}</Text>
                <CoverStats trip={trip} />
              </View>
            </SafeAreaView>
          </ImageBackground>
        ) : (
          navHeader
        )}

        <View style={[styles.sheet, !showCover && styles.sheetFlush]}>
          {showCover ? (
            <WorkspaceNav cat={cat} section={section} onSelectCat={selectCat} onSelectSection={setSection} />
          ) : null}
          {section === "access" && currentUserId
            ? trip.shareId
              ? <AccessPanel shareId={trip.shareId} currentUserId={currentUserId} />
              : <Text style={styles.loadingText}>Sharing will be available after the trip syncs. Check your connection.</Text>
            : <TripSection trip={trip} currentUser={currentUser} actions={actions} section={section} refreshVersion={refreshVersion} />}
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
      {settings}

      <CoverPickerModal
        visible={coverPickerOpen}
        trip={trip}
        onClose={() => setCoverPickerOpen(false)}
        onPick={(uri) => {
          actions.updateTripMeta(trip.id, { coverImage: uri });
          setCoverPickerOpen(false);
        }}
      />
    </View>
  );
}

function SettingAction({ id, icon, label, danger, disabled, onPress }: {
  id: string; icon: React.ComponentProps<typeof Ionicons>["name"]; label: string;
  danger?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" testID={id} accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.settingAction, (pressed || disabled) && styles.pressed]}>
      <Ionicons name={icon} size={21} color={danger ? colors.danger : colors.mint} />
      <Text style={[styles.uploadRowText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

function TripSettings({ trip, actions, onBack, onClose, onToggleLock, lockBusy }: {
  trip: Trip;
  actions: ReturnType<typeof usePersistedAppState>["actions"];
  onBack: () => void;
  onClose: () => void;
  onToggleLock?: () => void;
  lockBusy: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(trip.name);
  const [stops, setStops] = useState(() => destinationsFor(trip));
  const [duration, setDuration] = useState(() => String(itineraryLength(trip)));
  const [startDate, setStartDate] = useState(trip.startDate);

  function save() {
    if (!name.trim() || name.trim().length > 200) {
      return Alert.alert("Enter a trip name", "Use up to 200 characters.");
    }
    if (trip.itineraryLocked) {
      actions.updateTripMeta(trip.id, { name: name.trim() });
      onClose();
      return;
    }
    const route = routeFields(stops);
    if (typeof route === "string") return Alert.alert("Check the route", route);
    const dates = durationFields(duration, { ...trip, startDate });
    if (typeof dates === "string") return Alert.alert("Check trip duration", dates);
    actions.updateTripMeta(trip.id, { ...route, ...dates, startDate, name: name.trim() });
    onClose();
  }

  function duplicate() {
    actions.addTrip({
      name: ("Copy of " + trip.name).slice(0, 200),
      destination: trip.destination,
      destinations: destinationsFor(trip),
      routeMode: trip.routeMode,
      visibility: "private",
      travelers: trip.travelers,
      currency: trip.currency ?? "INR",
      budget: trip.budget,
      summary: trip.summary,
      tripType: trip.tripType,
      totalDays: trip.totalDays,
      activities: trip.activities.map(item => ({ ...item, status: "planned", confirmation: item.confirmation ? "tentative" : undefined })),
    });
    onBack();
  }

  function changeVisibility() {
    if (trip.visibility === "public") return actions.togglePublish(trip.id);
    Alert.alert("Make trip public?", trip.name, [
      { text: "Cancel", style: "cancel" },
      { text: "Make public", onPress: () => actions.togglePublish(trip.id) },
    ]);
  }

  function remove() {
    Alert.alert("Delete trip?", "This removes the entire trip and revokes all shared access when it syncs.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        actions.deleteTrip(trip.id);
        onBack();
      } },
    ]);
  }

  function cancelEdit() {
    setName(trip.name);
    setStops(destinationsFor(trip));
    setDuration(String(itineraryLength(trip)));
    setStartDate(trip.startDate);
    setEditing(false);
  }

  return <Modal visible transparent animationType="slide" onRequestClose={editing ? cancelEdit : onClose}>
    <KeyboardAvoidingView style={styles.modalKav} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.modalOverlay}>
        <View testID="trip-settings-sheet" accessibilityViewIsModal style={[styles.modalCard, { paddingBottom: spacing.lg + insets.bottom }]}>
          {editing ? (
            <SheetHeader title="Edit trip" action="Save" cancel={cancelEdit} save={save}
              cancelId="manage-cancel" saveId="manage-save" disabled={!name.trim() || lockBusy} />
          ) : (
            <View style={styles.heroTopRow}>
              <Text accessibilityRole="header" style={styles.modalTitle}>Trip settings</Text>
              <Pressable testID="close-trip-settings" accessibilityRole="button" accessibilityLabel="Close trip settings"
                style={styles.circleBtnSolid} onPress={onClose}>
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </Pressable>
            </View>
          )}
          <ScrollView key={editing ? "edit" : "menu"} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
            contentContainerStyle={{ gap: spacing.md, paddingVertical: spacing.md }}>
            {editing ? <>
              <InputField label="Trip name" placeholder="Trip name" value={name} onChangeText={setName} />
              {trip.itineraryLocked ? <Text style={styles.hintText}>Unlock the itinerary to change dates, duration or destinations.</Text> : <>
                <DateField label="Start date" value={startDate} onChange={setStartDate} />
                <InputField testID="trip-duration" label="Duration (days)" placeholder="5" value={duration} onChangeText={setDuration} keyboardType="numeric" />
                <DestinationEditor trip={trip} stops={stops} onChange={setStops} />
              </>}
            </> : <>
              <SettingAction id="manage-trip" icon="create-outline" label="Edit trip details" disabled={lockBusy} onPress={() => setEditing(true)} />
              {onToggleLock && <SettingAction id="toggle-itinerary-lock" icon={trip.itineraryLocked ? "lock-open-outline" : "lock-closed-outline"}
                label={trip.itineraryLocked ? "Unlock itinerary" : "Lock itinerary"} disabled={lockBusy} onPress={onToggleLock} />}
              <SettingAction id="trip-visibility" icon={trip.visibility === "public" ? "eye-off-outline" : "globe-outline"}
                label={trip.visibility === "public" ? "Make trip private" : "Make trip public"} onPress={changeVisibility} />
              <SettingAction id="duplicate-trip" icon="copy-outline" label="Duplicate without dates" onPress={duplicate} />
              <SettingAction id="delete-trip" icon="trash-outline" label="Delete trip" danger onPress={remove} />
            </>}
          </ScrollView>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function CoverPickerModal({
  visible,
  trip,
  onClose,
  onPick,
}: {
  visible: boolean;
  trip: Trip;
  onClose: () => void;
  onPick: (uri: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const photos = trip.media.filter((m) => m.type === "photo" && (m.uri || m.remoteUrl));

  async function fromDevice() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    });
    if (!result.canceled && result.assets.length > 0) onPick(result.assets[0].uri);
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalCard, { paddingBottom: spacing.lg + insets.bottom }]}>
          <View style={styles.modalHandle} />
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md }}>
            <Text style={styles.modalTitle}>Change cover photo</Text>
            <Text style={styles.modalSub}>Choose a trip photo or select one from your library.</Text>

            <Pressable accessibilityRole="button" accessibilityLabel="Choose from library" style={styles.uploadRow} onPress={fromDevice}>
              <Ionicons name="images-outline" size={20} color={colors.actionText} />
              <Text style={styles.uploadRowText}>Choose from library</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
            </Pressable>

            <Text style={styles.fieldLabel}>From trip photos</Text>
            {photos.length === 0 ? (
              <Text style={styles.hintText}>No photos added to this trip yet. Add some in the Group → Media tab.</Text>
            ) : (
              <View style={styles.coverGrid}>
                {photos.map((m, i) => {
                  const uri = (m.remoteUrl || m.uri) as string;
                  const active = trip.coverImage === uri;
                  return (
                    <Pressable accessibilityRole="button" accessibilityLabel={m.caption || "Trip photo " + (i + 1)} accessibilityState={{ selected: active }} key={m.id} onPress={() => onPick(uri)} style={styles.coverGridItem}>
                      <Image source={{ uri }} style={[styles.coverGridImg, active && styles.coverGridImgActive]} />
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Pressable accessibilityRole="button" style={styles.ghostBtn} onPress={onClose}>
              <Text style={styles.ghostBtnText}>Cancel</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/* ------------------------- Profile ------------------------- */

function ProfileScreen({
  user,
  trips,
  preferences,
  onBack,
  onOpenTrip,
  onSaveUser,
  onUpdatePreferences,
  onLogout,
  onAccountDeleted,
  onCreateTrip,
}: {
  user: UserProfile;
  trips: Trip[];
  preferences: Preferences;
  onBack: () => void;
  onOpenTrip: (tripId: string) => void;
  onSaveUser: (user: UserProfile) => void;
  onUpdatePreferences: (patch: Partial<Preferences>) => void;
  onLogout: () => void;
  onAccountDeleted?: () => Promise<void>;
  onCreateTrip: () => void;
}) {
  const [deleting, setDeleting] = useState(false);

  async function deleteAccount() {
    if (!onAccountDeleted || deleting) return;
    setDeleting(true);
    try {
      const appleCode = user.authMode === "apple" ? (await authorizeApple()).code : undefined;
      await tripsApi.deleteAccount(appleCode);
      await onAccountDeleted();
    } catch (error) {
      if (!appleCancelled(error)) Alert.alert("Couldn’t finish account deletion", "Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  function confirmDeletion() {
    Alert.alert("Delete your TripSee account?", "Your account and the trips you own will be permanently deleted. Other people will lose access to those trips.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete account", style: "destructive", onPress: () => void deleteAccount() },
    ]);
  }

  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"created" | "liked">("created");
  const [fullName, setFullName] = useState(user.fullName);
  const [homeCity, setHomeCity] = useState(user.homeCity ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [gender, setGender] = useState(user.gender);
  const [phone, setPhone] = useState(user.phone ?? "");

  const createdTrips = useMemo(() => API_CONFIG.enabled ? trips : trips.filter((t) => t.createdBy === user.fullName), [trips, user.fullName]);
  const likedTrips = useMemo(() => trips.filter((t) => t.likedBy.includes(user.fullName)), [trips, user.fullName]);
  const shownTrips = tab === "created" ? createdTrips : likedTrips;

  function saveProfile() {
    const profile = {
      ...user,
      fullName: fullName.trim() || user.fullName,
      homeCity: homeCity.trim() || undefined,
      bio: bio.trim() || undefined,
      gender,
      phone: phone.trim() || undefined,
    };
    if (API_CONFIG.enabled && phone !== (user.phone ?? "") && !phoneSchema.safeParse(phone).success) {
      return Alert.alert("Check phone number", "Enter 7–15 digits.");
    }
    if (API_CONFIG.enabled && !profileSchema.safeParse(profile).success) {
      return Alert.alert("Check your profile", "Use up to 100 characters for your name and 4,096 for each other field.");
    }
    onSaveUser(profile);
    setEditing(false);
  }

  function cancelEdit() {
    setFullName(user.fullName);
    setHomeCity(user.homeCity ?? "");
    setBio(user.bio ?? "");
    setGender(user.gender);
    setPhone(user.phone ?? "");
    setEditing(false);
  }

  if (editing) {
    return (
      <SafeAreaView style={styles.screenSafe} edges={["top", "left", "right"]}>
        <View style={styles.profileContent}>
          <SheetHeader title="Edit profile" cancel={cancelEdit} save={saveProfile} action="Save"
            cancelId="profile-cancel" saveId="profile-save" disabled={!fullName.trim()} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive"
          contentContainerStyle={[styles.profileContent, { paddingBottom: spacing.xl }]}>
          <View style={styles.settingsCard}>
            <InputField label="Full Name" value={fullName} onChangeText={setFullName} placeholder="Your name" />
            <InputField label="Home City" value={homeCity} onChangeText={setHomeCity} placeholder="e.g. Bengaluru" />
            <InputField label="Bio" value={bio} onChangeText={setBio} placeholder="A line about your travel style" />
            <InputField
              label="Phone"
              value={phone}
              onChangeText={setPhone}
              placeholder="+91 98XXXXXXXX"
              keyboardType="phone-pad"
            />
            {API_CONFIG.enabled && <GenderField value={gender} choose={setGender} />}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screenSafe} edges={["top", "left", "right"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.profileContent, { paddingBottom: spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.screenHeaderRow, { justifyContent: "flex-start" }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.headerBackBtn} onPress={onBack}>
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.screenTitle}>Profile</Text>
        </View>

        <View style={styles.profileHeaderCard}>
          <View style={styles.profileHeaderTop}>
            <Avatar name={user.fullName} size={72} />
            <View style={{ flex: 1 }}>
              <Text style={styles.profileName}>{user.fullName}</Text>
              <View style={styles.profileBadgeRow}>
                <View style={styles.authBadge}>
                  <Text style={styles.authBadgeText}>
                    {user.authMode === "google" ? "Google account" : user.authMode === "email" ? "Email account" : user.authMode === "apple" ? "Apple account" : "On-device demo"}
                  </Text>
                </View>
                {user.homeCity ? <Text style={styles.profileCity}>{user.homeCity}</Text> : null}
              </View>
            </View>
          </View>

          {user.bio ? <Text style={styles.profileBio}>{user.bio}</Text> : null}

          <Pressable accessibilityRole="button" style={styles.editBtn} onPress={() => setEditing(true)}>
            <Text style={styles.editBtnText}>Edit profile</Text>
          </Pressable>
        </View>

        <View style={styles.profileTabRow}>
          <Pressable
            accessibilityRole="tab" accessibilityState={{ selected: tab === "created" }}
            style={({ pressed }) => [styles.profileTab, tab === "created" && styles.profileTabActive, pressed && styles.pressed]}
            onPress={() => setTab("created")}
          >
            <Text style={[styles.profileTabText, tab === "created" && styles.profileTabTextActive]}>
              My trips ({createdTrips.length})
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab" accessibilityState={{ selected: tab === "liked" }}
            style={({ pressed }) => [styles.profileTab, tab === "liked" && styles.profileTabActive, pressed && styles.pressed]}
            onPress={() => setTab("liked")}
          >
            <Text style={[styles.profileTabText, tab === "liked" && styles.profileTabTextActive]}>
              Liked ({likedTrips.length})
            </Text>
          </Pressable>
        </View>

        {shownTrips.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>{tab === "created" ? "No trips yet" : "Nothing liked yet"}</Text>
            <Text style={styles.emptyState}>
              {tab === "created" ? "Create your first trip to see it here." : "Tap the heart on a trip to save it here."}
            </Text>
            {tab === "created" ? (
              <Pressable accessibilityRole="button" style={styles.emptyCtaBtn} onPress={onCreateTrip}>
                <Text style={styles.emptyCtaText}>{"\uFF0B"}  Create a trip</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          shownTrips.map((trip) => <MyTripRow key={trip.id} trip={trip} onPress={() => onOpenTrip(trip.id)} />)
        )}

        {!API_CONFIG.enabled && <View style={styles.settingsCard}>
          <Text style={styles.sectionHeading}>Settings</Text>
          <ToggleRow
            label="Push notifications"
            hint="Trip reminders and poll updates"
            value={preferences.pushNotifications}
            onToggle={() => onUpdatePreferences({ pushNotifications: !preferences.pushNotifications })}
          />
          <ToggleRow
            label="Public profile"
            hint="Let others discover your public trips"
            value={preferences.publicProfile}
            onToggle={() => onUpdatePreferences({ publicProfile: !preferences.publicProfile })}
          />

        </View>}

        {onAccountDeleted && <PanelButton id="delete-account" text={deleting ? "Deleting account…" : "Delete account"}
          disabled={deleting} danger onPress={confirmDeletion} />}
        <Pressable accessibilityRole="button" testID="logout" disabled={deleting} style={styles.logoutBtn} onPress={onLogout}>
          <Text style={styles.logoutText}>{API_CONFIG.enabled ? "Log out" : "Leave demo"}</Text>
        </Pressable>
        <ReleaseLinks />
      </ScrollView>
    </SafeAreaView>
  );
}

function MyTripRow({ trip, onPress }: { trip: Trip; onPress: () => void }) {
  const { duration, travelers } = tripLabels(trip);
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.myTripRow, pressed && styles.pressed]} onPress={onPress}>
      <Image source={{ uri: profileThumbnail(trip.coverImage) }} resizeMethod="resize" style={styles.myTripThumb} />
      <View style={{ flex: 1 }}>
        <Text style={styles.myTripName} numberOfLines={1}>
          {trip.name}
        </Text>
        <Text style={styles.myTripMeta} numberOfLines={1}>
          {routeLabel(trip)}
        </Text>
        <Text style={styles.myTripStats}>
          {duration} · {travelers}
        </Text>
      </View>
      <Text style={styles.myTripChevron}>{"\u203A"}</Text>
    </Pressable>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onToggle,
}: {
  label: string;
  hint: string;
  value: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={onToggle} style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleHint}>{hint}</Text>
      </View>
      <View style={[styles.toggleTrack, value && styles.toggleTrackOn]}>
        <View style={[styles.toggleThumb, value && styles.toggleThumbOn]} />
      </View>
    </Pressable>
  );
}

/* ------------------------- Create Trip ------------------------- */

function CreateTripModal({
  visible,
  onClose,
  onCreate,
}: {
  visible: boolean;
  onClose: () => void;
  onCreate: (
    trip: Omit<
      Trip,
      "id" | "createdBy" | "createdAt" | "likedBy" | "comments" | "members" | "activities" | "polls" | "tripExpenses" | "media"
    >
  ) => void;
}) {
  const [name, setName] = useState("");
  const [stops, setStops] = useState(emptyRoute);
  const [pinStopId, setPinStopId] = useState<string>();
  const pinStop = stops.find(stop => stop.id === pinStopId);
  const [totalDays, setTotalDays] = useState("");
  const [startDate, setStartDate] = useState<string | undefined>(undefined);
  const [travelers, setTravelers] = useState("1");
  const [currency, setCurrency] = useState<NonNullable<Trip["currency"]>>("INR");
  const [summary, setSummary] = useState("");
  const insets = useSafeAreaInsets();

  const durationNum = totalDays.trim() ? Number(totalDays) : undefined;
  const validDays = durationNum === undefined || (Number.isInteger(durationNum) && durationNum >= 1 && durationNum <= 365);
  const endPreview = startDate && validDays ? deriveEndDate(startDate, durationNum) : undefined;

  function reset() {
    setName("");
    setStops(emptyRoute());
    setTotalDays("");
    setStartDate(undefined);
    setTravelers("1");
    setCurrency("INR");
    setSummary("");
  }

  function cancel() {
    reset();
    onClose();
  }

  function submit() {
    if (!name.trim() || name.trim().length > 200) {
      return Alert.alert("Enter a trip name", "Use up to 200 characters.");
    }
    const route = routeFields(stops);
    if (typeof route === "string") return Alert.alert("Check the route", route);
    if (summary.length > 4096) {
      return Alert.alert("Shorten your summary", "Use up to 4,096 characters.");
    }
    if (!validDays || !Number.isInteger(Number(travelers)) || Number(travelers) < 1 || Number(travelers) > 1000) {
      return Alert.alert("Check the trip details", "Enter 1–365 days or leave duration blank, and 1–1,000 travelers.");
    }
    onCreate({
      name: name.trim(),
      ...route,
      totalDays: durationNum,
      visibility: "private",
      travelers: Math.max(1, Number(travelers || "1")),
      currency,
      summary: summary.trim() || undefined,
      coverImage: undefined,
      startDate,
      endDate: startDate ? deriveEndDate(startDate, durationNum) : undefined,
    });
    reset();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={pinStop ? () => setPinStopId(undefined) : cancel}>
      {visible && pinStop && <LocationPicker
        initialQuery={pinStop.name}
        initial={pinStop.lat != null && pinStop.lng != null
          ? { lat: pinStop.lat, lng: pinStop.lng, label: pinStop.location || pinStop.name } : undefined}
        onClose={() => setPinStopId(undefined)}
        onSelect={pin => {
          setStops(current => current.map(stop => stop.id === pinStop.id ? setDestinationPin(stop, pin) : stop));
          setPinStopId(undefined);
        }}
      />}
      <KeyboardAvoidingView style={[styles.modalKav, pinStop && { display: "none" }]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { paddingBottom: spacing.lg + insets.bottom }]}>
            <SheetHeader title="New trip" action="Create" cancel={cancel} save={submit}
              cancelId="trip-cancel" saveId="trip-save" disabled={!name.trim() || stops.some(stop => !stop.name.trim())} />
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              contentContainerStyle={{ gap: spacing.md }}
            >
            <Text style={styles.authCardSub}>Only a name and destination are required.</Text>

            <InputField testID="trip-name" label="Trip name" value={name} onChangeText={setName} placeholder="Monsoon Escape" />
            <DestinationEditor stops={stops} onChange={setStops} onEditPin={setPinStopId} />

            <View style={styles.twoCol}>
              <View style={styles.col}>
                <InputField testID="trip-duration" label="Days (optional)" value={totalDays} onChangeText={setTotalDays} placeholder="5" keyboardType="numeric" />
              </View>
              <View style={styles.col}>
                <InputField label="Travelers" value={travelers} onChangeText={setTravelers} placeholder="3" keyboardType="numeric" />
              </View>
            </View>

            <DateField
              label="Start date (optional)"
              value={startDate}
              onChange={setStartDate}
              placeholder="Pick a start date"
            />
            {endPreview ? (
              <Text style={styles.datePreview}>
                <Ionicons name="calendar-outline" size={12} color={colors.textTertiary} /> Ends {formatShortDate(endPreview)}
                {durationNum ? ` · ${durationNum} day${durationNum === 1 ? "" : "s"}` : ""}
              </Text>
            ) : null}

            <Disclosure id="trip-options" title="Currency and summary" summary={currency}>
              <View style={styles.segmentRow}>
                {tripCurrency.options.map(unit => (
                  <SegmentButton key={unit} id={"trip-currency-" + unit} label={unit}
                    active={currency === unit} onPress={() => setCurrency(unit)} />
                ))}
              </View>
              <InputField label="Summary" value={summary} onChangeText={setSummary} placeholder="Old city walks and lake sunsets" />
            </Disclosure>
            <Text style={styles.privacyNoteText}>New trips are private.</Text>
            </ScrollView>

          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ------------------------- Shared UI ------------------------- */

function Avatar({ name, size }: { name: string; size: number }) {
  const bg = avatarColor(name);
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.4 }]}>{initials(name)}</Text>
    </View>
  );
}

function InputField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  testID,
  secureTextEntry,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: "default" | "numeric" | "phone-pad" | "email-address";
  testID?: string;
  secureTextEntry?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputRow, focused && { borderColor: colors.mint }]}>
        <TextInput
          style={styles.fieldInput}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          testID={testID}
          accessibilityLabel={label}
          autoComplete={testID === "auth-email" ? "email" : testID === "auth-phone" ? "tel" :
            testID === "auth-name" ? "name" : testID === "recovery-password" ? "new-password" : undefined}
          secureTextEntry={secureTextEntry && !revealed}
          autoCapitalize={secureTextEntry || keyboardType === "email-address" ? "none" : testID === "auth-name" ? "words" : "sentences"}
          autoCorrect={secureTextEntry || keyboardType === "email-address" ? false : undefined}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          keyboardType={keyboardType}
        />
        {secureTextEntry && <Pressable accessibilityRole="button" accessibilityLabel={revealed ? "Hide password" : "Show password"}
          testID="auth-reveal" onPress={() => setRevealed(value => !value)} style={styles.iconButton}>
          <Ionicons name={revealed ? "eye-off-outline" : "eye-outline"} color={colors.textSecondary} size={21} />
        </Pressable>}
      </View>
    </View>
  );
}

function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]} onPress={onPress}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SegmentButton({ label, active, onPress, id, tab }: { id: string; tab?: boolean; label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable testID={id} accessibilityRole={tab ? "tab" : "button"} accessibilityState={{ selected: active }} style={({ pressed }) => [styles.segmentButton, active && styles.segmentButtonActive, pressed && styles.pressed]} onPress={onPress}>
      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
    </Pressable>
  );
}

/* ------------------------- Notifications ------------------------- */

function NotificationsScreen({
  sharing, sharedActive, selectShared, pendingInvites,
  notifications,
  currentUser,
  seenAt,
  pendingSync,
  onOpenTrip,
  onOpenProfile,
  onMarkSeen,
}: {
  sharing?: React.ReactNode;
  sharedActive: boolean;
  selectShared: (value: boolean) => void;
  pendingInvites: number;
  notifications: AppNotification[];
  currentUser: string;
  seenAt?: string;
  pendingSync: boolean;
  onOpenTrip: (tripId: string) => void;
  onOpenProfile: () => void;
  onMarkSeen: () => void;
}) {
  // Snapshot the seen cutoff on mount so unread highlighting stays stable
  // during the visit, then clear the badge.
  const [seenSnapshot] = useState(seenAt);
  useEffect(() => {
    if (!sharedActive) onMarkSeen();
  }, [onMarkSeen, sharedActive]);

  return (
    <SafeAreaView style={styles.screenSafe} edges={["top", "left", "right"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.profileContent, { paddingBottom: spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.screenHeaderRow}>
          <Text accessibilityRole="header" style={styles.screenTitle}>Alerts</Text>
          <Pressable testID="open-profile" accessibilityRole="button" accessibilityLabel="Open profile" onPress={onOpenProfile} hitSlop={8}>
            <Avatar name={currentUser} size={40} />
            {pendingSync ? <View style={styles.headerSyncDot} /> : null}
          </Pressable>
        </View>

        {sharing ? (
          <View style={styles.segmentRow}>
            <SegmentButton tab id="alerts-activity" label="Trip activity" active={!sharedActive} onPress={() => selectShared(false)} />
            <SegmentButton tab id="alerts-shared" label={`Trips & invites${pendingInvites ? " (" + pendingInvites + ")" : ""}`}
              active={sharedActive} onPress={() => selectShared(true)} />
          </View>
        ) : <Text accessibilityRole="header" style={styles.sectionHeading}>Trip activity</Text>}
        {sharing && <View style={!sharedActive && { display: "none" }}>{sharing}</View>}
        {sharedActive ? null : notifications.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No recent activity</Text>
            <Text style={styles.emptyState}>
              Trip activity, new polls, expenses and published trips will show up here.
            </Text>
          </View>
        ) : (
          notifications.map((n) => {
            const unread = !seenSnapshot || n.createdAt > seenSnapshot;
            const row = (
              <View style={[styles.notifRow, unread && styles.notifRowUnread]}>
                <View style={styles.notifIconWrap}>
                  <Text style={styles.notifIcon}>{n.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.notifTitle}>{n.title}</Text>
                  {n.body ? (
                    <Text style={styles.notifBody} numberOfLines={2}>
                      {n.body}
                    </Text>
                  ) : null}
                  <Text style={styles.notifTime}>{formatSyncTime(n.createdAt)}</Text>
                </View>
                {unread ? <View style={styles.notifUnreadDot} /> : null}
              </View>
            );
            return n.tripId ? (
              <Pressable accessibilityRole="button" accessibilityLabel={[unread ? "Unread" : "", n.title, n.body].filter(Boolean).join(". ")} key={n.id} onPress={() => onOpenTrip(n.tripId as string)}>
                {row}
              </Pressable>
            ) : (
              <View key={n.id}>{row}</View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function TabBar({
  activeScreen,
  unreadCount,
  onFeed,
  onAddTrip,
  onNotifications,
}: {
  activeScreen: AppScreen;
  unreadCount: number;
  onFeed: () => void;
  onAddTrip: () => void;
  onNotifications: () => void;
}) {
  const feedActive = activeScreen === "feed";
  const notifActive = activeScreen === "notifications";
  const { bottomOffset } = useTabBarInsets();
  return (
    <View style={[styles.tabBar, { marginBottom: bottomOffset }]}>
      <Pressable accessibilityRole="tab" accessibilityLabel="Trips" accessibilityState={{ selected: feedActive }}
        style={({ pressed }) => [styles.tabItem, pressed && styles.pressed]} onPress={onFeed}>
        <Ionicons name={feedActive ? "home" : "home-outline"} size={22} color={feedActive ? colors.mint : colors.textSecondary} />
        <Text style={[styles.tabLabel, feedActive && styles.tabLabelActive]}>Trips</Text>
      </Pressable>
      <Pressable testID="add-trip" accessibilityRole="button" accessibilityLabel="Create trip"
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]} onPress={onAddTrip}>
        <Ionicons name="add" size={32} color={colors.background} />
      </Pressable>
      <Pressable testID="alerts-tab" accessibilityRole="tab" accessibilityLabel={unreadCount ? "Alerts, " + unreadCount + " unread" : "Alerts"}
        accessibilityState={{ selected: notifActive }} style={({ pressed }) => [styles.tabItem, pressed && styles.pressed]} onPress={onNotifications}>
        <View>
          <Ionicons name={notifActive ? "notifications" : "notifications-outline"} size={22} color={notifActive ? colors.mint : colors.textSecondary} />
          {unreadCount > 0 && <View style={styles.syncDot}>
            <Text style={styles.syncDotText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
          </View>}
        </View>
        <Text style={[styles.tabLabel, notifActive && styles.tabLabelActive]}>Alerts</Text>
      </Pressable>
    </View>
  );
}

/* ------------------------- helpers ------------------------- */

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const avatarPalette = ["#A93D35", "#995225", "#815D12", "#276297", "#7043AD", "#167364"];
function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return avatarPalette[Math.abs(hash) % avatarPalette.length];
}

function formatSyncTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "just now";
  const diff = Math.max(0, Date.now() - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(iso).toLocaleDateString();
}

/* ------------------------- styles ------------------------- */

const styles = StyleSheet.create({
  warning: { color: colors.warning, fontSize: typography.body },
  appRoot: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  loadingText: { color: colors.textSecondary, fontSize: typography.body, fontWeight: "600" },
  screenSafe: { flex: 1, backgroundColor: colors.background },
  scrimBottom: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(4,12,20,0.62)" },

  pressed: { opacity: 0.8 },
  signupCode: { backgroundColor: colors.surface, color: colors.textPrimary, borderWidth: 1,
    borderColor: colors.borderStrong, borderRadius: radius.md, padding: spacing.md, minHeight: 60,
    textAlign: "center", letterSpacing: 6, fontVariant: ["tabular-nums"], fontSize: typography.h1 },
  authCard: { paddingTop: spacing.xl, gap: spacing.lg },
  authCardTitle: { color: colors.textPrimary, fontSize: typography.h1, fontWeight: "800" },
  authCardSub: { color: colors.textSecondary, fontSize: typography.body },
  authSwitch: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  switchText: { fontSize: typography.body, textAlign: "center", color: colors.mint, fontWeight: "700" },
  demoHint: { fontSize: typography.caption, color: colors.gold, fontWeight: "600" },
  inputRow: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.md,
    backgroundColor: colors.surface, borderColor: colors.borderStrong },
  fieldInput: { flex: 1, minHeight: 50, paddingHorizontal: spacing.md, color: colors.textPrimary, fontSize: typography.body },
  iconButton: { minWidth: 48, minHeight: 48, justifyContent: "center", alignItems: "center" },

  /* Feed */
  feedContent: { paddingHorizontal: spacing.lg },
  feedHeaderBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  feedTitle: { color: colors.textPrimary, fontSize: typography.display, fontWeight: "800", letterSpacing: -0.8 },
  syncRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  feedSubtitle: { color: colors.textSecondary, fontSize: typography.caption, flex: 1 },
  refreshLink: { color: colors.textSecondary, fontSize: typography.caption },
  emptyCard: { padding: spacing.lg, alignItems: "center", gap: spacing.sm },
  emptyScene: { marginHorizontal: -spacing.lg, alignItems: "center" },
  firstTripCopy: { width: "100%", maxWidth: 460, alignSelf: "center", padding: spacing.sm, gap: spacing.md },
  firstTripTitle: { color: colors.textPrimary, textAlign: "center", fontSize: typography.h1, fontWeight: "800" },
  firstTripHint: { color: colors.textSecondary, textAlign: "center", fontSize: typography.body, lineHeight: 23 },
  cardLike: { position: "absolute", right: 10, top: 10, minHeight: 48, minWidth: 48, borderRadius: radius.pill,
    paddingHorizontal: spacing.md, gap: 5, alignItems: "center", justifyContent: "center", flexDirection: "row",
    backgroundColor: "rgba(8,22,33,0.85)" },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, minHeight: 50, color: colors.textPrimary, fontSize: typography.body },
  chipScroller: { marginHorizontal: -spacing.lg },
  chipRow: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    minHeight: 48, justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.mint, borderColor: colors.mint },
  chipText: { color: colors.textSecondary, fontWeight: "700", fontSize: typography.caption },
  chipTextActive: { color: colors.background },

  tripCard: {
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    ...shadow.card,
  },
  tripCover: { minHeight: 180, paddingTop: spacing.md, justifyContent: "space-between", gap: 44, backgroundColor: colors.surfaceMuted },
  tripCoverBottom: { padding: spacing.lg, backgroundColor: "rgba(8,22,33,0.77)" },
  tripName: { color: colors.onImage, fontSize: 22, fontWeight: "700" },
  tripDestination: { color: colors.onImageMuted, fontSize: typography.body, marginTop: 2, fontWeight: "600" },
  tripBody: { padding: spacing.md },
  tripFooterRow: { gap: spacing.sm, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  byText: { flex: 1, color: colors.textSecondary, fontSize: typography.caption, fontWeight: "600" },

  pill: {
    marginLeft: spacing.sm,
    backgroundColor: "rgba(8,22,33,0.82)",
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    alignSelf: "flex-start",
  },
  pillText: { color: colors.onImage, fontSize: typography.micro, fontWeight: "700", letterSpacing: 0.3 },
  settingAction: {
    minHeight: 48, flexDirection: "row", gap: spacing.md, alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingVertical: spacing.sm,
  },
  uploadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  uploadRowText: { flex: 1, color: colors.textPrimary, fontSize: typography.body, fontWeight: "700" },
  coverGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  coverGridItem: {},
  coverGridImg: {
    width: 104,
    height: 70,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: "transparent",
  },
  coverGridImgActive: { borderColor: colors.primary },
  heartBtnActive: { backgroundColor: "#501E32", borderColor: colors.like },


  emptyWrap: { paddingVertical: spacing.xxl, alignItems: "center", gap: spacing.xs },
  emptyTitle: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "800" },
  emptyState: { color: colors.textTertiary, textAlign: "center", lineHeight: 20 },

  avatar: { alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: "800" },

  /* Details */
  detailsRoot: { flex: 1, backgroundColor: colors.background },
  detailsScroll: {},
  hero: { minHeight: 245, backgroundColor: colors.surface, justifyContent: "space-between" },
  heroImg: { resizeMode: "cover" },
  heroSafe: { flexGrow: 1, gap: spacing.xl, justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.xl + spacing.lg },
  heroTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.sm },
  circleBtn: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: "rgba(8,22,33,0.82)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroActionsRight: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  followPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 44,
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    backgroundColor: "rgba(8,22,33,0.82)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  followPillActive: { backgroundColor: "rgba(47,214,166,0.18)", borderColor: colors.mint },
  followPillText: { color: colors.onImage, fontWeight: "800", fontSize: typography.caption },
  heroBottom: { gap: spacing.xs },
  heroTitle: { color: colors.onImage, fontSize: typography.display, fontWeight: "900" },
  coverStats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xl, alignItems: "center", marginTop: spacing.sm },
  coverStat: { flexDirection: "row", alignItems: "center", gap: 6 },
  coverCount: { color: colors.onImage, fontSize: typography.body, fontWeight: "700", fontVariant: ["tabular-nums"] },

  itinHeader: { backgroundColor: colors.background },
  itinHeaderSafe: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  itinTitle: { flex: 1, marginHorizontal: spacing.sm, color: colors.textPrimary, fontSize: typography.h3, fontWeight: "700" },
  circleBtnSolid: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },

  sheet: {
    backgroundColor: colors.background,
    marginTop: -24,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    gap: spacing.md,
  },
  sheetFlush: {
    marginTop: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    paddingTop: spacing.md,
  },

  sectionHeading: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "800", marginTop: spacing.sm },

  /* Inputs / buttons */
  fieldWrap: { gap: spacing.xs },
  fieldLabel: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "700" },
  primaryButton: {
    minHeight: 52, justifyContent: "center", paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    alignItems: "center",
    paddingVertical: spacing.md + 2,
    ...shadow.floating,
  },
  primaryButtonText: { color: "#fff", fontWeight: "800", fontSize: typography.body },
  segmentRow: { flexDirection: "row", gap: spacing.sm },
  segmentButton: {
    minHeight: 48, justifyContent: "center",
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.surfaceMuted,
  },
  segmentButtonActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  segmentText: { textAlign: "center", paddingHorizontal: 4, color: colors.textSecondary, fontWeight: "700" },
  segmentTextActive: { color: colors.actionText },

  /* Tab bar */
  tabBar: { marginHorizontal: spacing.md, marginTop: spacing.xs, minHeight: TAB_BAR_HEIGHT,
    padding: spacing.sm, borderRadius: radius.xl, backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", ...shadow.floating },
  tabItem: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 2 },
  tabLabel: { fontSize: typography.caption, color: colors.textSecondary, textAlign: "center", fontWeight: "600" },
  tabLabelActive: { color: colors.mint },
  fab: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.mint,
    alignItems: "center", justifyContent: "center" },
  syncDot: {
    position: "absolute",
    top: -4,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  syncDotText: { color: "#0B0F17", fontSize: 9, fontWeight: "900" },

  headerSyncDot: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.gold,
    borderWidth: 2,
    borderColor: colors.background,
  },

  screenHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  headerBackBtn: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },

  notifRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  notifRowUnread: { borderColor: colors.primary, backgroundColor: colors.surfaceElevated },
  notifIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  notifIcon: { fontSize: 18 },
  notifTitle: { color: colors.textPrimary, fontWeight: "700", fontSize: typography.caption },
  notifBody: { color: colors.textSecondary, fontSize: typography.caption, marginTop: 2 },
  notifTime: { color: colors.textTertiary, fontSize: typography.micro, marginTop: 3 },
  notifUnreadDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },

  /* Profile */
  profileContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  screenTitle: { color: colors.textPrimary, fontSize: typography.display, fontWeight: "900" },
  profileHeaderCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadow.card,
  },
  profileHeaderTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  profileName: { color: colors.textPrimary, fontSize: typography.h1, fontWeight: "900" },
  profileBadgeRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xs, flexWrap: "wrap" },
  authBadge: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(79,169,255,0.35)",
  },
  authBadgeText: { color: colors.accent, fontSize: typography.micro, fontWeight: "700" },
  profileCity: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "600" },
  profileBio: { color: colors.textSecondary, lineHeight: 21, fontSize: typography.body },
  editBtn: {
    minHeight: 48, justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    paddingVertical: spacing.sm + 2,
  },
  editBtnText: { color: colors.actionText, fontWeight: "800" },
  emptyCtaBtn: {
    minHeight: 48,
    marginTop: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCtaText: { color: "#fff", fontWeight: "800", fontSize: typography.body },
  settingsCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  profileTabRow: { flexDirection: "row", gap: spacing.sm },
  profileTab: {
    minHeight: 48, justifyContent: "center",
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.surfaceMuted,
  },
  profileTabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  profileTabText: { color: colors.textSecondary, fontWeight: "700", fontSize: typography.caption },
  profileTabTextActive: { color: "#fff" },
  myTripRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm + 2,
  },
  myTripThumb: { width: 72, height: 72, borderRadius: radius.sm },
  myTripName: { color: colors.textPrimary, fontWeight: "800", fontSize: typography.body },
  myTripMeta: { color: colors.textSecondary, fontSize: typography.caption, marginTop: 2 },
  myTripStats: { color: colors.textTertiary, fontSize: typography.micro, marginTop: spacing.xs, fontWeight: "600" },
  myTripChevron: { color: colors.textTertiary, fontSize: 24, fontWeight: "700" },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  toggleLabel: { color: colors.textPrimary, fontWeight: "700", fontSize: typography.body },
  toggleHint: { color: colors.textTertiary, fontSize: typography.caption, marginTop: 2 },
  toggleTrack: {
    width: 50,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
    justifyContent: "center",
  },
  toggleTrackOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.textTertiary },
  toggleThumbOn: { backgroundColor: "#fff", alignSelf: "flex-end" },
  logoutBtn: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "rgba(255,90,95,0.4)",
    backgroundColor: "rgba(255,90,95,0.12)",
    alignItems: "center",
    paddingVertical: spacing.md,
  },
  logoutText: { color: colors.danger, fontWeight: "800" },

  /* Modal */
  modalKav: { flex: 1 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: colors.backgroundAlt,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    maxHeight: "90%",
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalHandle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
    marginBottom: spacing.md,
  },
  modalTitle: { color: colors.textPrimary, fontSize: typography.h2, fontWeight: "900" },
  modalSub: { color: colors.textSecondary, fontSize: typography.caption, marginTop: -spacing.xs },
  hintText: { color: colors.textTertiary, fontSize: typography.micro },
  privacyNoteText: { flex: 1, color: colors.textSecondary, fontSize: typography.caption, lineHeight: 18 },
  datePreview: { color: colors.textTertiary, fontSize: typography.caption, marginTop: -spacing.xs },
  twoCol: { flexDirection: "row", gap: spacing.sm },
  col: { flex: 1 },
  ghostBtn: {
    minHeight: 50, justifyContent: "center",
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceMuted,
  },
  ghostBtnText: { color: colors.textSecondary, fontWeight: "800" },
});
