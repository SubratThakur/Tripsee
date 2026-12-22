// Keep the demo and email builds usable without Google OAuth credentials.
function productionLink(name) {
  const url = URL.parse(process.env[name] ?? "");
  if (!url || url.protocol !== "https:" || url.username || url.password || url.hostname === "localhost") {
    throw new Error(name + " must point to a public HTTPS page for production");
  }
}

module.exports = ({ config }) => {
  const ios = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const variant = process.env.EXPO_PUBLIC_TRIPSEE_VARIANT;
  const staging = variant === "staging";
  const appleSignIn = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "1";
  if (variant && !staging && variant !== "production") {
    throw new Error("Expected staging or production in EXPO_PUBLIC_TRIPSEE_VARIANT");
  }
  if (variant) {
    const api = URL.parse(process.env.EXPO_PUBLIC_API_URL ?? "");
    if (!api || api.protocol !== "https:" || api.pathname.replace(/\/+$/, "") !== "/v1" ||
      api.username || api.password || api.search || api.hash) {
      throw new Error("Release builds require an HTTPS EXPO_PUBLIC_API_URL ending in /v1");
    }
    if (variant === "production" && api.hostname === "tripsee-staging-api.onrender.com") {
      throw new Error("The production build cannot use the TripSee staging API");
    }
  }
  if (variant === "production") {
    productionLink("EXPO_PUBLIC_PRIVACY_URL");
    productionLink("EXPO_PUBLIC_SUPPORT_URL");
    if (ios && process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() && !appleSignIn) {
      throw new Error("Enable Apple sign-in alongside iOS Google sign-in, or omit the production iOS Google client");
    }
  }
  const appId = staging ? "com.tripsee.mobile.staging"
    : variant === "production" ? "com.tripsee.mobile"
    : process.env.TRIPSEE_APP_ID || "com.tripsee.mobile";
  if (ios && !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(ios)) {
    throw new Error("Expected an iOS OAuth client ID in EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID");
  }
  return {
    ...config,
    web: { ...config.web, bundler: "metro" },
    experiments: {
      ...config.experiments,
      baseUrl: process.env.TRIPSEE_WEB_BASE_PATH || config.experiments?.baseUrl,
    },
    name: staging ? "TripSee Staging" : config.name,
    scheme: staging ? "tripsee-staging" : config.scheme,
    ios: { ...config.ios, bundleIdentifier: appId, usesAppleSignIn: appleSignIn },
    android: { ...config.android, package: appId },
    plugins: [...config.plugins, "./withIosPodMinimum", ...(ios ? [["@react-native-google-signin/google-signin", {
      iosUrlScheme: ios.split(".").reverse().join("."),
    }]] : [])],
  };
};
