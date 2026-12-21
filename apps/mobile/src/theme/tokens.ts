export const colors = {
  background: "#081621",
  backgroundAlt: "#0C1C2A",
  surface: "#112536",
  surfaceMuted: "#172F42",
  surfaceElevated: "#1A3549",
  textPrimary: "#F6FAFC",
  textSecondary: "#BDD0DC",
  textTertiary: "#9DB5C5",
  border: "#294459",
  borderStrong: "#698BA2",
  primary: "#087266",
  primaryDeep: "#075C56",
  actionText: "#80EBD5",
  primarySoft: "rgba(63,195,174,0.12)",
  accent: "#69E4CB",
  accentSoft: "rgba(105,228,203,0.16)",
  mint: "#69E4CB",
  gold: "#FFCD76",
  like: "#FF8295",
  likeSoft: "rgba(255,77,109,0.18)",
  success: "#69E4CB",
  warning: "#FFCD76",
  danger: "#FF918C",
  onImage: "#FFFFFF",
  onImageMuted: "rgba(255,255,255,0.82)",
  scrimTop: "rgba(8,11,17,0.10)",
  scrimBottom: "rgba(8,11,17,0.82)",
  glass: "rgba(20,27,39,0.72)",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
};

export const typography = {
  display: 30,
  h1: 25,
  h2: 20,
  h3: 17,
  body: 16,
  caption: 13,
  micro: 12,
};

export const shadow = {
  card: {
    shadowColor: "#000000",
    shadowOpacity: 0.19,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  floating: {
    shadowColor: "#000000",
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
} as const;
