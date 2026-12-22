import { appleProvider } from "./apple.js";
import { buildApp, listenBacklog } from "./app.js";
import { configureVerificationMail } from "./signup.js";
import { connect } from "./db.js";
import { checkProductionEnv } from "./production.js";

checkProductionEnv(process.env);
const { db, pool } = connect();
const verification = configureVerificationMail();
const app = buildApp(db, true, {
  photon: process.env.PHOTON_URL,
  driving: process.env.OSRM_DRIVING_URL,
  walking: process.env.OSRM_WALKING_URL,
}, verification.mail, appleProvider());
if (verification.issues.length) {
  app.log.warn({ issues: verification.issues }, "Verification email is unavailable");
}
app.addHook("onClose", async () => pool.end());
pool.on("error", () => app.log.error("Idle database connection failed"));

try {
  await app.listen({
    backlog: listenBacklog,
    host: process.env.HOST ?? "127.0.0.1",
    port: Number(process.env.PORT ?? "3000"),
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => void app.close());
  }
} catch (error) {
  app.log.error({ name: error instanceof Error ? error.name : "Unknown" }, "Startup failed");
  await app.close();
  process.exitCode = 1;
}
