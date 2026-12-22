export function checkProductionEnv(env: NodeJS.ProcessEnv) {
  if (env.TRIPSEE_RUNTIME !== "production") return;
  const gmail = env.TRIPSEE_MAIL_PROVIDER === "gmail";
  const sender = gmail ? ["TRIPSEE_GMAIL_USER", "TRIPSEE_GMAIL_APP_PASSWORD"] : ["TRIPSEE_RESEND_API_KEY", "TRIPSEE_EMAIL_FROM"];
  const missing = ["DATABASE_URL", "TRIPSEE_OTP_KEY", ...sender]
    .filter(name => !env[name]?.trim());
  if (missing.length) throw new Error("Missing production environment variables: " + missing.join(", "));

  if (!/^[a-f\d]{64}$/i.test(env.TRIPSEE_OTP_KEY?.trim() ?? "")) {
    throw new Error("TRIPSEE_OTP_KEY must be a 64-character hexadecimal secret");
  }
  if (!gmail && /@resend\.dev\b/i.test(env.TRIPSEE_EMAIL_FROM ?? "")) {
    throw new Error("Production email requires a verified sending domain");
  }
  const apple = ["APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"];
  const applePresent = apple.filter(name => env[name]?.trim());
  if (applePresent.length && applePresent.length !== apple.length) {
    throw new Error("Set all Apple sign-in server variables when enabling Apple sign-in");
  }
}
