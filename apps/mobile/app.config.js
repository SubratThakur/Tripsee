// Keep the demo and email builds usable without Google OAuth credentials.
module.exports = ({ config }) => {
  const ios = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const appId = process.env.TRIPSEE_APP_ID || "com.tripsee.mobile";
  if (ios && !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(ios)) {
    throw new Error("Expected an iOS OAuth client ID in EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID");
  }
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier: appId },
    android: { ...config.android, package: appId },
    plugins: [...config.plugins, "./withIosPodMinimum", ...(ios ? [["@react-native-google-signin/google-signin", {
      iosUrlScheme: ios.split(".").reverse().join("."),
    }]] : [])],
  };
};
