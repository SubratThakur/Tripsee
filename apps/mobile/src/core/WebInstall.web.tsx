import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, spacing, typography } from "../theme/tokens";

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };
type InstallNavigator = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<{ platform: string }[]>;
};

function isAppleMobile() {
  const { userAgent, maxTouchPoints } = navigator;
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

function browserInstructions() {
  const { userAgent } = navigator;
  if (isAppleMobile()) {
    return "In Safari, tap Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.";
  }
  if (/Android/.test(userAgent)) {
    return "In Chrome, tap the three-dot menu → Install and create shortcut → Install. Other browsers may call this Install app or Add to Home screen.";
  }
  if (/Macintosh.*Version\/.*Safari/.test(userAgent)) return "In Safari, choose File → Add to Dock, then click Add.";
  return "Look for the install icon in the address bar or choose Install TripSee from your browser menu if available.";
}

export function WebInstall({ children }: PropsWithChildren) {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const prompt = useRef<InstallPrompt | undefined>(undefined);
  const android = available && /Android/.test(navigator.userAgent);
  const appleMobile = available && isAppleMobile();

  useEffect(() => {
    const browser = navigator as InstallNavigator;
    const mode = window.matchMedia("(display-mode: standalone)");
    let active = true;
    let installed = false;
    const sync = () => setAvailable(!installed && !mode.matches && !browser.standalone);
    const markInstalled = () => {
      installed = true;
      prompt.current = undefined;
      sync();
    };
    const capturePrompt = (event: Event) => {
      if (typeof (event as InstallPrompt).prompt !== "function") return;
      event.preventDefault();
      prompt.current = event as InstallPrompt;
    };
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", markInstalled);
    mode.addEventListener("change", sync);
    sync();
    void browser.getInstalledRelatedApps?.().then(apps => {
      if (active && apps.some(app => app.platform === "webapp")) markInstalled();
    }).catch(() => {});
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", markInstalled);
      mode.removeEventListener("change", sync);
    };
  }, []);

  async function install() {
    const pending = prompt.current;
    if (!pending) {
      setShowInstructions(show => !show);
      return;
    }
    prompt.current = undefined;
    setShowInstructions(false);
    try {
      const result = await pending.prompt();
      if (result.outcome === "accepted") setAvailable(false);
    } catch {
      setShowInstructions(true);
    }
  }

  return <View style={styles.root}>
    {available && !dismissed && <SafeAreaView edges={["top", "left", "right"]} style={styles.banner}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Install TripSee"
          accessibilityState={{ expanded: showInstructions }} testID="install-tripsee"
          style={({ pressed }) => [styles.install, pressed && styles.pressed]} onPress={install}>
          <Ionicons name="download-outline" size={19} color={colors.mint} />
          <Text style={styles.label}>Install TripSee</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss install option" testID="dismiss-install-tripsee"
          style={({ pressed }) => [styles.close, pressed && styles.pressed]} onPress={() => setDismissed(true)}>
          <Ionicons name="close" size={21} color={colors.textSecondary} />
        </Pressable>
      </View>
      {showInstructions ? <Text testID="tripsee-install-instructions" accessibilityLiveRegion="polite"
        style={styles.instructions}>{browserInstructions()}</Text> : appleMobile ?
        <Text testID="tripsee-install-ios-hint" style={styles.instructions}>Safari · Share → Add to Home Screen</Text> : android &&
        <Text testID="tripsee-install-android-hint" style={styles.instructions}>Android Chrome · Menu → Install and create shortcut</Text>}
    </SafeAreaView>}
    <View style={styles.root}>{children}</View>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  banner: { backgroundColor: colors.surfaceMuted, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  row: { flexDirection: "row", alignItems: "center", alignSelf: "center", maxWidth: 620, width: "100%", paddingLeft: spacing.md },
  install: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  label: { color: colors.textPrimary, fontWeight: "700", fontSize: typography.caption, flexShrink: 1 },
  close: { minWidth: 48, minHeight: 44, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.65 },
  instructions: { color: colors.textSecondary, paddingHorizontal: spacing.md, paddingBottom: spacing.sm,
    alignSelf: "center", maxWidth: 620, width: "100%", fontSize: typography.caption },
});
