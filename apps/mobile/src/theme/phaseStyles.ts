import { colors } from "./tokens";

export type PhaseTone = {
  badgeBg: string;
  badgeText: string;
  leftAccent: string;
};

export const phaseStyles: Record<number, PhaseTone> = {
  1: {
    badgeBg: "#E8F0FE",
    badgeText: "#185ABC",
    leftAccent: "#1A73E8",
  },
  2: {
    badgeBg: "#E8F5E9",
    badgeText: "#196A34",
    leftAccent: "#34A853",
  },
  3: {
    badgeBg: "#FFF4E5",
    badgeText: "#8B4F00",
    leftAccent: "#FB8C00",
  },
  4: {
    badgeBg: "#F3E8FD",
    badgeText: "#6B2EA8",
    leftAccent: "#A142F4",
  },
  5: {
    badgeBg: "#FFE9E7",
    badgeText: "#9A251D",
    leftAccent: colors.danger,
  },
};
