import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const base = new URL(process.argv[2]);
assert(!base.username && !base.password && !base.search && !base.hash && base.pathname === "/",
  "Supply the API origin without credentials, query, or path.");
assert(base.protocol === "https:" || (base.protocol === "http:" && base.hostname === "127.0.0.1"),
  "Use HTTPS for hosted staging.");
const { TRIPSEE_SMOKE_EMAIL: email, TRIPSEE_SMOKE_PASSWORD: password } = process.env;
assert(Boolean(email) === Boolean(password), "Set both staging test-account variables or leave both unset.");

async function request(path, status, { method = "GET", body, token } = {}) {
  const response = await fetch(new URL(path, base), {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  assert.equal(response.status, status, method + " " + path);
  return status === 204 ? undefined : response.json();
}

async function ready() {
  for (let attempt = 1; attempt <= 24; attempt++) {
    try {
      assert.equal((await request("/health", 200)).ok, true);
      return;
    } catch (error) {
      if (attempt === 24) throw error;
      await delay(2000);
    }
  }
}

await ready();
await request("/v1/me", 401);
console.log("Database health and unauthenticated access checks passed.");
if (!email || !password) {
  console.log("Authenticated checks require a dedicated staging test account.");
} else {
  const { token, userId } = await request("/v1/auth/login", 200, { method: "POST", body: { email, password } });
  assert(typeof token === "string" && token.length > 0 && typeof userId === "string", "Login returned an invalid session.");
  const id = randomUUID();
  const now = new Date().toISOString();
  const trip = { id, name: "Staging smoke test", destination: "Geneva", visibility: "private",
    travelers: 1, createdAt: now, updatedAt: now, createdBy: "Staging test",
    likedBy: [], comments: [], members: [], activities: [], polls: [], tripExpenses: [], media: [] };
  async function mutate(op) {
    const mutationId = randomUUID();
    const { accepted } = await request("/v1/sync/mutations", 200, {
      method: "POST", token, body: { items: [{
        id: mutationId, entity: "trip", entityId: id, op, updatedAt: op === "upsert" ? now : new Date().toISOString(),
        ...(op === "upsert" ? { data: trip } : {}),
      }] },
    });
    assert(accepted.includes(mutationId), "Trip mutation rejected.");
  }
  try {
    assert.equal((await request("/v1/me", 200, { token })).userId, userId);
    try {
      await mutate("upsert");
      assert((await request("/v1/sync/changes", 200, { token })).trips.some(item => item.id === id),
        "Trip was missing from sync.");
    } finally {
      await mutate("delete");
    }
    assert((await request("/v1/sync/changes", 200, { token })).deletedTripIds.includes(id),
      "Deleted trip was missing from sync.");
  } finally {
    await request("/v1/auth/logout", 204, { method: "POST", token });
  }
  await request("/v1/me", 401, { token });
  console.log("Login, trip creation, database sync, cleanup, and session revocation passed.");
}
