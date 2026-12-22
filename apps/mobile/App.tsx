import { MotionProvider } from "./src/theme/Motion";
import React from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WebExperience } from "./src/core/WebExperience";
import { WebInstall } from "./src/core/WebInstall";
import { EndToEndFlowApp } from "./src/core/EndToEndFlowApp";

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <MotionProvider>
        <WebExperience>
          <WebInstall>
            <EndToEndFlowApp />
          </WebInstall>
        </WebExperience>
      </MotionProvider>
    </SafeAreaProvider>
  );
}
