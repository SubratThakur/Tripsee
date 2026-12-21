import { createHash, randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { buildApp } from "../src/app.js";
import * as schema from "../src/schema.js";
import { startFixture } from "./fixture.js";

async function seed(pool: Pool, token: string) {
  const snapshot = {
    name: "Coast", destination: "Goa", visibility: "private", travelers: 5,
    createdBy: "Traveler", createdAt: new Date().toISOString(), members: [], media: [],
    likedBy: [], polls: [], comments: [], tripExpenses: [],
    activities: Array.from({ length: 20 }, (_, i) => ({
      id: String(i), day: 1 + Math.floor(i / 4), title: "Stop " + i, category: "Beach", status: "planned",
    })),
  };
  await pool.query(`
    INSERT INTO users(email, password_hash, profile)
    SELECT n || '@example.test', 'disabled', jsonb_build_object('fullName','User ' || n,'authMode','email')
    FROM generate_series(1,1000) n
  `);
  await pool.query(`
    INSERT INTO sessions(user_id, token_hash, expires_at)
    SELECT id, CASE WHEN email='2@example.test' THEN $1 ELSE id::text END, now() + interval '1 hour'
    FROM users
  `, [createHash("sha256").update(token).digest("hex")]);
  await pool.query(`
    INSERT INTO trips(owner_id, id, snapshot, updated_at)
    SELECT id, n::text, $1::jsonb || jsonb_build_object('id',n::text), now() - n * interval '1 day'
    FROM users CROSS JOIN generate_series(1,10) n
  `, [JSON.stringify(snapshot)]);
  const { rows } = await pool.query<{ share_id: string }>(`
    SELECT share_id FROM trips JOIN users ON users.id=owner_id
    WHERE users.email IN ('1@example.test','1000@example.test') AND trips.id='1'
    ORDER BY (users.email='1@example.test') DESC
  `);
  const [busy, standard] = rows.map(row => row.share_id);
  await pool.query(`
    INSERT INTO memberships(share_id, user_id, role)
    SELECT share_id, u.id, 'traveler' FROM trips JOIN users owner ON owner.id = trips.owner_id
    CROSS JOIN LATERAL generate_series(1, CASE WHEN share_id=$1 THEN 100 ELSE 5 END) n
    JOIN users u ON u.email = ((split_part(owner.email, '@', 1)::int - 1 + n) % 1000 + 1) || '@example.test'
    WHERE trips.id='1'
  `, [busy]);
  await pool.query(`
    INSERT INTO group_polls(share_id, created_by, title, type, options)
    SELECT share_id, owner_id, 'Choice ' || n, 'single', ARRAY['Beach','Museum','Cafe']
    FROM trips CROSS JOIN LATERAL generate_series(1, CASE WHEN share_id=$1 THEN 100 ELSE 5 END) n
    WHERE id='1'
  `, [busy]);
  await pool.query(`
    INSERT INTO poll_ballots(poll_id,user_id,choices)
    SELECT p.id, user_id, ARRAY[CASE WHEN $1 THEN 1 ELSE split_part(u.email, '@', 1)::int % 3 END]
    FROM group_polls p JOIN memberships USING (share_id) JOIN users u ON u.id = user_id
  `, [process.env.UNANIMOUS === "1"]);
  await pool.query("ANALYZE");
  return { busy, standard };
}

type Plan = { "Node Type": string; "Index Name"?: string; "Actual Rows": number;
  "Shared Hit Blocks": number; "Shared Read Blocks": number; Plans?: Plan[] };
type Explain = { Plan: Plan; "Planning Time": number; "Execution Time": number };
function path(plan: Plan): string {
  const label = plan["Index Name"] ?? plan["Node Type"];
  return plan.Plans ? label + "(" + plan.Plans.map(path).join(", ") + ")" : label;
}

async function measure(pool: Pool, query: string, params: unknown[]) {
  const times: number[] = [];
  const planning: number[] = [];
  for (let i = 0; i < 23; i++) {
    const { rows } = await pool.query<{ "QUERY PLAN": Explain[] }>(
      "EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) " + query, params,
    );
    const result = rows[0]["QUERY PLAN"][0];
    if (i < 3) continue;
    times.push(result["Execution Time"]);
    planning.push(result["Planning Time"]);
    if (i === 22) {
      const plan = result.Plan;
      times.sort((a, b) => a - b);
      planning.sort((a, b) => a - b);
      console.log({ rows: plan["Actual Rows"], planMsP50: planning[9], execMsP50: times[9], execMsP95: times[18],
        hit: plan["Shared Hit Blocks"], read: plan["Shared Read Blocks"], path: path(plan) });
    }
  }
}

const fixture = await startFixture();
const pool = fixture.db.$client;
const queries: { query: string; params: unknown[] }[] = [];
// Capture actual authenticated read queries, without copying the service's SQL into this harness.
const app = buildApp(drizzle(pool, { schema, logger: {
  logQuery(query, params) {
    if (/^\s*(select|with)\b/i.test(query)) queries.push({ query, params });
  },
} }));
try {
  const token = randomBytes(32).toString("hex");
  const { standard, busy } = await seed(pool, token);
  console.log((await pool.query("SELECT version(), (SELECT count(*) FROM poll_ballots) AS ballots")).rows[0]);
  for (const [label, url] of [
    ["pull", "/v1/sync/changes"],
    ["ordinary", "/v1/sharing/" + standard + "/polls"],
    ["busy", "/v1/sharing/" + busy + "/polls"],
  ]) {
    queries.length = 0;
    const reply = await app.inject({ method: "GET", url, headers: { authorization: "Bearer " + token } });
    if (reply.statusCode !== 200 || !queries.length) throw new Error(label + " failed: " + reply.statusCode);
    console.log(label, reply.rawPayload.length, "response bytes");
    for (const { query, params } of queries) await measure(pool, query, params);
  }
} finally {
  await app.close();
  await fixture.close();
}
