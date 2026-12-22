import { tripsApi } from "../../mobile/src/api/tripsApi";
import type { Gender } from "@tripsee/shared";
import type { AppleProvider } from "../src/apple.js";
import type { Providers } from "../src/routes.js";
import { randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import EmbeddedPostgres from "embedded-postgres";
import { buildApp } from "../src/app.js";
import { connect } from "../src/db.js";
export async function startFixture(providers: Providers = {}, apple?: AppleProvider) {
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject).listen(0, "127.0.0.1", resolve);
  });
  const address = probe.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  const password = randomBytes(24).toString("hex");
  const pg = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(), "tripsee-test-")),
    port: address.port, user: "postgres", password,
    persistent: false, autoRehydrateSymlinks: true, onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  const { db, pool } = connect(`postgres://postgres:${password}@127.0.0.1:${address.port}/postgres`);
  // pool.end() can resolve once idle clients are removed from the pool,
  // before their sockets close. Wait for each end event before stopping Postgres.
  const disconnected: Promise<void>[] = [];
  pool.on("connect", client => {
    disconnected.push(new Promise<void>(resolve => client.once("end", resolve)));
  });
  const mailbox = new Map<string, string>();
  const mail = { key: randomBytes(32), send: async (email: string, code: string) => { mailbox.set(email, code); } };
  const app = buildApp(db, false, providers, mail, apple);
  async function requestCode(email: string) {
    const response = await app.inject({ method: "POST", url: "/v1/auth/register/code", payload: { email } });
    if (response.statusCode !== 204) throw new Error("Failed test delivery: " + response.statusCode);
    return mailbox.get(email.toLowerCase())!;
  }
  async function register(email: string, password: string, fullName: string, gender: Gender, phone?: string) {
    await tripsApi.requestSignupCode(email);
    return tripsApi.register(email, password, fullName, gender, mailbox.get(email.toLowerCase())!, phone);
  }
  async function close() {
    await app.close();
    await pool.end();
    await Promise.all(disconnected);
    await pg.stop();
  }
  try {
    await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle/", import.meta.url)) });
    return { db, app, pool, close, mail, mailbox, requestCode, register };
  } catch (error) {
    await close();
    throw error;
  }
}
