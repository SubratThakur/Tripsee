import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, radius, spacing, typography } from "../theme/tokens";
import { useMotion } from "../theme/Motion";

type Props = {
  status: string;
  problem?: string;
  retry?: () => void;
  logout?: () => void;
};

export function LaunchScreen({ status, problem, retry, logout }: Props) {
  const motion = useMotion();
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion || problem) return;
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(phase, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(phase, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    pulse.start();
    return () => { pulse.stop(); phase.setValue(0); };
  }, [motion, phase, problem]);

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.body} testID="launch-screen">
        <View accessible accessibilityLabel="TripSee" style={styles.brand}>
          <Animated.View style={{ transform: [{ translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}>
            <Image accessible={false} source={require("../../assets/mark.png")} style={styles.pin} />
          </Animated.View>
          <Animated.View style={[styles.shadow, { transform: [{ scaleX: phase.interpolate({ inputRange: [0, 1], outputRange: [1, 0.65] }) }] }]} />
          <Text style={styles.name}>Trip<Text style={{ color: colors.mint }}>See</Text></Text>
        </View>
        <View style={styles.message}>
          {problem && <Text style={styles.problem} accessibilityRole="alert">{problem}</Text>}
          <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text>
          {retry && <Pressable testID="launch-retry" accessibilityRole="button" onPress={retry}
            style={({ pressed }) => [styles.retry, pressed && { opacity: 0.8 }]}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>}
          {logout && <Pressable accessibilityRole="button" onPress={logout} style={styles.logout}>
            <Text style={styles.logoutText}>Log out</Text>
          </Pressable>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: spacing.xl },
  brand: { alignItems: "center" },
  pin: { width: 104, height: 104 },
  shadow: { width: 44, height: 6, borderRadius: radius.pill, backgroundColor: colors.accentSoft, marginTop: 4 },
  name: { color: colors.textPrimary, fontSize: 38, fontWeight: "800", letterSpacing: -1.2, marginTop: spacing.md },
  message: { alignItems: "center", marginTop: spacing.lg, maxWidth: 330, gap: spacing.sm },
  problem: { fontSize: typography.h2, fontWeight: "700", color: colors.textPrimary, textAlign: "center" },
  status: { color: colors.textSecondary, fontSize: typography.body, textAlign: "center" },
  retry: { minHeight: 50, paddingHorizontal: spacing.xxl, marginTop: spacing.md, backgroundColor: colors.mint,
    borderRadius: radius.lg, justifyContent: "center" },
  retryText: { fontSize: typography.body, color: colors.background, fontWeight: "700" },
  logout: { justifyContent: "center", minHeight: 48, paddingHorizontal: spacing.lg },
  logoutText: { color: colors.textSecondary, fontSize: typography.body },
});
