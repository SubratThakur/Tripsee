import { Alert } from "../components/Alert";
import React from "react";
import { Linking, StyleSheet, View } from "react-native";
import { PanelButton } from "./PanelControls";
import { spacing } from "../theme/tokens";

const links = [
  { label: "Privacy policy", url: process.env.EXPO_PUBLIC_PRIVACY_URL },
  { label: "Support", url: process.env.EXPO_PUBLIC_SUPPORT_URL },
].filter(({ url }) => url?.startsWith("https://"));

export function ReleaseLinks() {
  if (!links.length) return null;
  return <View style={styles.links}>
    {links.map(({ label, url }) => <PanelButton key={label} text={label} onPress={() => {
      if (url) void Linking.openURL(url).catch(() => Alert.alert("Couldn’t open the page", "Try again when you’re online."));
    }} />)}
  </View>;
}

const styles = StyleSheet.create({
  links: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
