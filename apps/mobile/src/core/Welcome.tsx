import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, radius, spacing } from "../theme/tokens";
import { useMotion } from "../theme/Motion";
import { ReleaseLinks } from "./ReleaseLinks";

export function Brand({ compact = false }: { compact?: boolean }) {
  const size = compact ? 32 : 50;
  return (
    <View accessible accessibilityLabel="TripSee" style={styles.brand}>
      <Image accessible={false} source={require("../../assets/mark.png")} style={{ width: size, height: size }} />
      <Text style={[styles.word, compact && { fontSize: 24 }]}>Trip<Text style={{ color: colors.mint }}>See</Text></Text>
    </View>
  );
}

export function Landscape() {
  const enabled = useMotion();
  const flight = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!enabled) { flight.setValue(1); return; }
    flight.setValue(0);
    const glide = Animated.timing(flight, {
      toValue: 1, duration: 1050, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    glide.start();
    return () => glide.stop();
  }, [enabled, flight]);
  return (
    <View style={styles.scene} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={require("../../assets/dusk.png")} style={styles.landscape} />
      <Animated.View style={{ position: "absolute", left: "69%", top: "18%",
        opacity: flight.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateX: flight.interpolate({ inputRange: [0, 1], outputRange: [-165, 0] }) },
          { translateY: flight.interpolate({ inputRange: [0, 0.6, 1], outputRange: [52, 11, 0] }) },
          { rotate: flight.interpolate({ inputRange: [0, 1], outputRange: ["-30deg", "-8deg"] }) },
        ] }}>
        <Ionicons name="airplane" size={34} color={colors.onImage} />
      </Animated.View>
    </View>
  );
}

export function Welcome({ children, compact = false, onBack, backDisabled }: React.PropsWithChildren<{
  compact?: boolean; onBack?: () => void; backDisabled?: boolean;
}>) {
  const header = <View style={styles.brandRow}>
    {onBack && <Pressable testID="auth-back" accessibilityRole="button" accessibilityLabel="Back to sign in"
      accessibilityState={{ disabled: backDisabled }} disabled={backDisabled} onPress={onBack}
      style={({ pressed }) => [styles.back, (pressed || backDisabled) && styles.dim]}>
      <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
    </Pressable>}
    <Brand compact={compact} />
  </View>;
  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        {compact && header}
        <ScrollView testID="welcome-scroll" keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          contentContainerStyle={[styles.scroll, compact && styles.formScroll]}>
          <View style={styles.frame}>
            {!compact && <>{header}<Landscape /></>}
            <View style={styles.copy}>
              {!compact && <>
                <Text accessibilityRole="header" style={styles.headline}>One trip.{"\n"}Everyone’s plans.</Text>
                <Text style={styles.detail}>Map each stop, build a day-by-day itinerary and split costs with friends.</Text>
              </>}
              {children}
              <ReleaseLinks />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Landing({ onChoose }: { onChoose: (creating: boolean) => void }) {
  return (
    <Welcome>
      <Pressable accessibilityRole="button" accessibilityLabel="Create account" testID="welcome-create" onPress={() => onChoose(true)}
        style={({ pressed }) => [styles.start, pressed && { opacity: 0.8 }]}>
        <Text style={styles.startLabel}>Create account</Text>
        <Ionicons name="arrow-forward" size={21} color={colors.background} />
      </Pressable>
      <Pressable accessibilityRole="button" testID="welcome-login" onPress={() => onChoose(false)}
        style={({ pressed }) => [styles.login, pressed && { backgroundColor: colors.surfaceMuted }]}>
        <Text style={styles.loginLabel}>Sign in</Text>
      </Pressable>
    </Welcome>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingVertical: spacing.lg },
  formScroll: { justifyContent: "flex-start", paddingTop: 0 },
  frame: { maxWidth: 530, width: "100%", alignItems: "center" },
  brandRow: { width: "100%", minHeight: 48, justifyContent: "center" },
  back: { position: "absolute", left: spacing.md, height: 48, width: 48, justifyContent: "center", alignItems: "center", zIndex: 1 },
  dim: { opacity: 0.55 },
  brand: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" },
  word: { color: colors.textPrimary, fontSize: 34, fontWeight: "800", letterSpacing: -1.2 },
  scene: { width: "100%", maxWidth: 620, aspectRatio: 420 / 310, overflow: "hidden" },
  landscape: { width: "100%", height: "100%" },
  copy: { width: "100%", paddingHorizontal: spacing.xl, gap: spacing.md, marginTop: spacing.sm },
  headline: { color: colors.textPrimary, fontSize: 36, fontWeight: "800", letterSpacing: -1.2 },
  detail: { color: colors.textSecondary, fontSize: 17, lineHeight: 25, marginBottom: spacing.md },
  start: { minHeight: 56, flexDirection: "row", gap: spacing.sm, justifyContent: "center", alignItems: "center",
    backgroundColor: colors.mint, borderRadius: radius.lg, padding: spacing.md },
  startLabel: { fontSize: 17, fontWeight: "800", color: colors.background, flexShrink: 1 },
  login: { minHeight: 52, justifyContent: "center", alignItems: "center", borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.borderStrong, padding: spacing.sm },
  loginLabel: { fontSize: 17, fontWeight: "700", color: colors.textPrimary },
});
