import { useEffect, useState, type PropsWithChildren } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Brand, Landscape } from "./Welcome";
import { colors, radius, spacing, typography } from "../theme/tokens";

type BrowserDevice = Navigator & { userAgentData?: { mobile: boolean } };

function DesktopIntro() {
  const { width } = useWindowDimensions();
  const [notice, setNotice] = useState("");
  const invite = typeof window !== "undefined" && /^#join\/[a-f0-9]{64}$/.test(window.location.hash);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Link copied.");
    } catch {
      setNotice("Copy the address from your browser.");
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.page} testID="tripsee-desktop-intro">
      <View style={[styles.layout, width >= 850 && styles.columns]}>
        <View style={styles.copy}>
          <View style={styles.brand}><Brand /></View>
          <Text accessibilityRole="header" style={styles.title}>Plan the trip together.</Text>
          <Text style={styles.description}>Build an itinerary, share it with your travelers, and keep track of group decisions and expenses.</Text>
          <View style={styles.devices}>
            <Text accessibilityRole="header" style={styles.deviceTitle}>Open the beta on your phone or tablet</Text>
            <Text style={styles.deviceText}>iPhone or iPad · Safari</Text>
            <Text style={styles.deviceText}>Android phone or tablet · Chrome</Text>
            <Pressable testID="copy-mobile-link" accessibilityRole="button" onPress={copyLink}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
              <Text style={styles.buttonText}>{invite ? "Copy invitation link" : "Copy TripSee link"}</Text>
            </Pressable>
            {notice && <Text accessibilityLiveRegion="polite" style={styles.deviceText}>{notice}</Text>}
          </View>
        </View>
        <View style={styles.art}><Landscape /></View>
      </View>
    </ScrollView>
  );
}

export function WebExperience({ children }: PropsWithChildren) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const updateHeight = () => {
      if (viewport.scale === 1) root.style.setProperty("--tripsee-viewport-height", `${viewport.height}px`);
    };
    updateHeight();
    viewport.addEventListener("resize", updateHeight);
    return () => {
      viewport.removeEventListener("resize", updateHeight);
      root.style.removeProperty("--tripsee-viewport-height");
    };
  }, []);

  if (typeof navigator !== "undefined") {
    const { userAgent, maxTouchPoints, userAgentData } = navigator as BrowserDevice;
    if (userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(userAgent) ||
        (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) return children;
  }
  return <DesktopIntro />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1, justifyContent: "center", padding: spacing.xxl },
  layout: { maxWidth: 1120, width: "100%", alignSelf: "center", gap: spacing.xxl },
  columns: { flexDirection: "row", alignItems: "center" },
  copy: { flex: 1, gap: spacing.lg },
  brand: { alignSelf: "flex-start" },
  title: { color: colors.textPrimary, fontWeight: "800", fontSize: 48, lineHeight: 52, letterSpacing: -1.6 },
  description: { color: colors.textSecondary, fontSize: 18, lineHeight: 28 },
  devices: { borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.lg, gap: spacing.sm },
  deviceTitle: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "700" },
  deviceText: { color: colors.textSecondary, fontSize: typography.body, lineHeight: 22 },
  button: { backgroundColor: colors.mint, borderRadius: radius.md, minHeight: 44, paddingHorizontal: spacing.lg,
    justifyContent: "center", alignSelf: "flex-start", marginTop: spacing.sm },
  buttonText: { color: colors.background, fontSize: typography.body, fontWeight: "700" },
  pressed: { opacity: 0.8 },
  art: { flex: 1, width: "100%", overflow: "hidden", borderRadius: radius.xl },
});
