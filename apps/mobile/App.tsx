import { MotionProvider } from "./src/theme/Motion";
import React from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { EndToEndFlowApp } from "./src/core/EndToEndFlowApp";

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <MotionProvider>
        <EndToEndFlowApp />
      </MotionProvider>
    </SafeAreaProvider>
  );
}
