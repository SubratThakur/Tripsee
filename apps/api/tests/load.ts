import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { listenBacklog } from "../src/app.js";
import { memberships, trips, sessions, users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

const count = Number(process.env.LOAD_USERS ?? 100);
if (![100, 1000].includes(count)) throw new Error("Use 100 or 1000 users");
const mode = process.env.LOAD_MODE ?? "burst";
if (!["cold", "burst", "steady"].includes(mode)) throw new Error("Choose cold, burst or steady");
const { db, app, pool, close } = await startFixture();
try {
  const accounts = await db.insert(users).values(Array.from({ length: count + 1 }, (_, i) => ({
    email: `user${i}@example.test`, passwordHash: "disabled",
    profile: { authMode: "email" as const, fullName: `Tester ${i}` },
  }))).returning({ id: users.id });
  const host = accounts.pop()!;
  const [{ shareId }] = await db.insert(trips).values({
    ownerId: host.id, id: "poll-load", updatedAt: new Date(),
    snapshot: { id: "poll-load", name: "Ferry", destination: "Port", visibility: "private", travelers: count,
      createdAt: new Date().toISOString(), createdBy: "Host", likedBy: [], comments: [], members: [],
      activities: [], polls: [], tripExpenses: [], media: [] },
  }).returning({ shareId: trips.shareId });
  await db.insert(memberships).values(accounts.map(({ id }, i) => ({
    shareId, userId: id, role: i === 0 ? "admin" as const : "traveler" as const,
  })));
  const tokens = accounts.map(() => randomBytes(32).toString("hex"));
  await db.insert(sessions).values(accounts.map(({ id }, i) => ({
    userId: id, tokenHash: createHash("sha256").update(tokens[i]).digest("hex"),
    expiresAt: new Date(Date.now() + 300_000),
  })));
  const routes = new Map<string, number[]>();
  app.addHook("onResponse", async (req, res) => {
    const key = [req.method, req.routeOptions.url, res.statusCode].join(" ");
    const times = routes.get(key) ?? [];
    times.push(res.elapsedTime);
    routes.set(key, times);
  });
  const url = await app.listen({ host: "127.0.0.1", port: 0, backlog: listenBacklog });
  const script = fileURLToPath(new URL("../../../infrastructure/load/sync.js", import.meta.url));
  const cpu = process.cpuUsage();
  const start = performance.now();
  let peakRss = 0, peakWaiting = 0, peakClients = 0;
  const sample = setInterval(() => {
    peakWaiting = Math.max(peakWaiting, pool.waitingCount);
    peakClients = Math.max(peakClients, pool.totalCount);
    peakRss = Math.max(peakRss, process.memoryUsage.rss());
  }, 10);
  try {
    const { stdout, stderr } = await promisify(execFile)("k6", ["run", "--quiet", "--no-usage-report", script], {
      env: {
        PATH: process.env.PATH, TEST_USERS: String(count), TEST_MODE: mode,
        TEST_SHARE_ID: shareId, TEST_PORT: new URL(url).port, TEST_TOKENS: JSON.stringify(tokens),
      },
    });
    console.log(stdout, stderr);
  } finally {
    clearInterval(sample);
    const used = process.cpuUsage(cpu);
    console.log({ mode, count, peakWaiting, peakClients, peakRssMiB: Math.round(peakRss / 1048576),
      nodeCpuMs: Math.round((used.user + used.system) / 1000), wallMs: Math.round(performance.now() - start) });
    for (const [key, times] of routes) {
      times.sort((a, b) => a - b);
      console.log(key, times.length, "p95 ms", times[Math.ceil(times.length * 0.95) - 1].toFixed(1));
    }
  }
} catch (error) {
  if (error instanceof Error && "stdout" in error) console.error(error.stdout);
  console.error(error instanceof Error ? error.message.slice(0, 500) : "Load run failed");
  process.exitCode = 1;
} finally {
  await close();
}
