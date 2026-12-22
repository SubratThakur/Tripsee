import { Alert } from "../components/Alert";
import React from "react";
import { ActionSheetIOS, findNodeHandle, Platform, Pressable, StyleSheet, type View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { MemberRole } from "@tripsee/shared";
import { colors } from "../theme/tokens";

export const roleLabels = { owner: "Owner", admin: "Admin", traveler: "Traveler", follower: "Follower" };
const memberRoles: MemberRole[] = ["traveler", "follower", "admin"];

type Props = {
  id: string;
  name: string;
  role: MemberRole;
  available?: MemberRole[];
  shared?: boolean;
  disabled?: boolean;
  change: (role: MemberRole) => void;
  remove: () => void;
};

export function MemberActions({ id, name, role, available = memberRoles, shared, disabled, change, remove }: Props) {
  const anchor = React.useRef<View>(null);
  function open() {
    const title = `${name} · ${roleLabels[role]}`;
    const choices = available.filter(next => next !== role).map(next => ({
      text: `Change to ${roleLabels[next]}`,
      onPress: () => {
        if (!shared) return change(next);
        Alert.alert(`Change ${name}’s role?`, `Their new role will be ${roleLabels[next]}.`, [
          { text: "Cancel", style: "cancel" },
          { text: "Change role", onPress: () => change(next) },
        ]);
      },
    }));
    const cancel = { text: "Cancel", style: "cancel" } as const;
    const removal = {
      text: shared ? "Remove from trip" : "Remove traveler",
      onPress: () => Alert.alert(`Remove ${name}?`, shared
        ? "They’ll lose access to this trip."
        : "They’ll be removed from your traveler list. Existing expenses will stay unchanged.",
        [cancel, { text: "Remove", style: "destructive", onPress: remove }]),
    };

    if (Platform.OS === "ios") {
      const options = [...choices, removal];
      ActionSheetIOS.showActionSheetWithOptions({
        title, userInterfaceStyle: "dark",
        anchor: findNodeHandle(anchor.current) ?? undefined,
        options: [...options.map(option => option.text), cancel.text],
        destructiveButtonIndex: choices.length,
        cancelButtonIndex: options.length,
      }, index => options[index]?.onPress());
    } else {
      // Android alerts allow three buttons, including Cancel.
      Alert.alert(title, undefined, [cancel, removal, {
        text: "Change role", onPress: () => Alert.alert(title, undefined, [cancel, ...choices]),
      }]);
    }
  }

  return (
    <Pressable ref={anchor} accessibilityRole="button" accessibilityLabel={`Manage ${name}, ${roleLabels[role]}`}
      disabled={disabled} accessibilityState={{ disabled }} testID={id} onPress={open}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dim]}>
      <Ionicons name="ellipsis-horizontal-circle-outline" color={colors.mint} size={25} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.6 },
});
