// Keep the demo and email builds usable without Google OAuth credentials.
module.exports = ({ config }) => {
  const ios = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const variant = process.env.EXPO_PUBLIC_TRIPSEE_VARIANT;
  const staging = variant === "staging";
  if (variant && !staging && variant !== "production") {
    throw new Error("Expected staging or production in EXPO_PUBLIC_TRIPSEE_VARIANT");
  }
  if (variant) {
    const api = URL.parse(process.env.EXPO_PUBLIC_API_URL ?? "");
    if (!api || api.protocol !== "https:" || api.pathname.replace(/\/+$/, "") !== "/v1" ||
      api.username || api.password || api.search || api.hash) {
      throw new Error("Release builds require an HTTPS EXPO_PUBLIC_API_URL ending in /v1");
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
    name: staging ? "TripSee Staging" : config.name,
    scheme: staging ? "tripsee-staging" : config.scheme,
    ios: { ...config.ios, bundleIdentifier: appId, usesAppleSignIn: process.env.EXPO_PUBLIC_APPLE_SIGN_IN === "1" },
    android: { ...config.android, package: appId },
    plugins: [...config.plugins, "./withIosPodMinimum", ...(ios ? [["@react-native-google-signin/google-signin", {
      iosUrlScheme: ios.split(".").reverse().join("."),
    }]] : [])],
  };
};
