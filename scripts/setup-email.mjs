import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
async function configure() {
  if (!process.stdin.isTTY) throw new Error("Use a private interactive terminal.");
  let hidden = false;
  const output = new Writable({ write(chunk, _, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  } });
  const input = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  let user, pass;
  try {
    user = (process.argv[2] ?? await input.question("Dedicated TripSee Gmail address: ")).trim().toLowerCase();
    if (!/^[a-z0-9.]+@gmail\.com$/.test(user)) throw new Error("Enter the dedicated Gmail address.");
    process.stdout.write("Google app password for " + user + " (hidden): ");
    hidden = true;
    pass = (await input.question("")).replace(/\s/g, "");
    process.stdout.write("\n");
    if (!/^[a-zA-Z0-9]{16}$/.test(pass)) throw new Error("Expected a 16-character app password.");
  } finally {
    input.close();
  }
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
  });
  try {
    await transport.verify();
  } catch {
    throw new Error("Gmail SMTP verification failed. Check your connection and app password. Nothing saved.");
  } finally { transport.close(); }

  const path = ".env";
  let env = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (existsSync(path)) chmodSync(path, 0o600);
  const key = env.match(/^TRIPSEE_OTP_KEY=([a-f0-9]{64})$/m)?.[1] ?? randomBytes(32).toString("hex");
  for (const [name, value] of Object.entries({
    TRIPSEE_GMAIL_USER: user, TRIPSEE_GMAIL_APP_PASSWORD: pass, TRIPSEE_OTP_KEY: key,
  })) {
    const entry = new RegExp("^[ \\t]*(?:export[ \\t]+)?" + name + "[ \\t]*=.*$", "gm");
    env = env.replace(entry, "");
    env = env.trimEnd() + "\n" + name + "=" + value + "\n";
  }
  writeFileSync(path, env, { mode: 0o600 });
  console.log("Gmail verified. Saved server settings to " + process.cwd() + "/.env");
}
configure().catch(error => { console.error(error.message); process.exitCode = 1; });
