import React, { createContext, useContext, useEffect, useState } from "react";
import { AccessibilityInfo, Modal, type ModalProps } from "react-native";

const Motion = createContext(false);
export const useMotion = () => useContext(Motion);

export function MotionProvider({ children }: React.PropsWithChildren) {
  // Opt in only after the OS confirms motion is allowed.
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let pending = true;
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", reduced => {
      pending = false;
      setEnabled(!reduced);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (pending) setEnabled(!reduced);
    }).catch(() => {});
    return () => { pending = false; listener.remove(); };
  }, []);
  return <Motion.Provider value={enabled}>{children}</Motion.Provider>;
}

export function MotionModal(props: ModalProps) {
  const enabled = useMotion();
  return <Modal {...props} animationType={enabled ? props.animationType : "none"} />;
}
