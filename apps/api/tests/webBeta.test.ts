import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { startFixture } from "./fixture.js";

test("the new beta origin can verify, sync and share while the legacy origin still works", async () => {
  const fixture = await startFixture();
  const origin = "https://gettripsee.github.io";
  const legacyOrigin = "https://subratthakur.github.io";
  const app = buildApp(fixture.db, false, {}, fixture.mail, undefined, [origin, legacyOrigin]);
  try {
    const preflight = (requestOrigin: string) => app.inject({
      url: "/v1/sync/changes", method: "OPTIONS",
      headers: {
        origin: requestOrigin, "access-control-request-method": "GET",
        "access-control-request-headers": "authorization,if-none-match",
      },
    });
    const allowed = await preflight(origin);
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe(origin);
    expect(allowed.headers["access-control-allow-credentials"]).toBeUndefined();
    expect((await preflight(legacyOrigin)).headers["access-control-allow-origin"]).toBe(legacyOrigin);
    expect((await preflight("https://another.example")).headers["access-control-allow-origin"]).toBeUndefined();

    async function request(method: "GET" | "POST", url: string, status: number, body?: object, token?: string) {
      const reply = await app.inject({
        method, url,
        headers: { origin, ...(token ? { authorization: "Bearer " + token } : {}) },
        payload: body,
      });
      expect(reply.statusCode, method + " " + url).toBe(status);
      expect(reply.headers["access-control-allow-origin"]).toBe(origin);
      return reply;
    }
    async function register(name: string) {
      const email = `${name.toLowerCase()}@example.test`;
      await request("POST", "/v1/auth/register/code", 204, { email });
      const code = fixture.mailbox.get(email);
      expect(code).toMatch(/^\d{6}$/);
      const reply = await request("POST", "/v1/auth/register", 201, {
        email, code, password: randomUUID(), fullName: name, phone: "+12025550123", gender: "Woman",
      });
      return reply.json<{ token: string }>().token;
    }
    const owner = await register("Owner");
    const guest = await register("Guest");
    const id = randomUUID();
    const time = new Date().toISOString();
    const snapshot = {
      id, name: "Goa weekend", destination: "Goa", visibility: "private", travelers: 2,
      createdAt: time, updatedAt: time, createdBy: "Owner",
      likedBy: [], comments: [], members: [], activities: [], polls: [], tripExpenses: [], media: [],
    };
    const mutationId = randomUUID();
    const push = await request("POST", "/v1/sync/mutations", 200, {
      items: [{ id: mutationId, entity: "trip", entityId: id, op: "upsert", updatedAt: time, data: snapshot }],
    }, owner);
    expect(push.json().accepted).toEqual([mutationId]);
    const pull = await request("GET", "/v1/sync/changes", 200, undefined, owner);
    expect(pull.headers["access-control-expose-headers"]).toBe("ETag");
    expect(pull.headers.etag).toBeDefined();
    expect(pull.json().trips).toContainEqual(expect.objectContaining({ id, name: "Goa weekend" }));
    const { shareId } = pull.json().revisions[0];
    await request("GET", `/v1/sharing/${shareId}/access`, 403, undefined, guest);
    const invite = await request("POST", `/v1/sharing/${shareId}/invitations`, 201, { role: "traveler" }, owner);
    await request("POST", "/v1/sharing/accept", 200, { token: invite.json().token }, guest);
    await request("POST", "/v1/sharing/accept", 404, { token: invite.json().token }, guest);
    const access = await request("GET", `/v1/sharing/${shareId}/access`, 200, undefined, guest);
    expect(access.json().role).toBe("traveler");
    const inbox = await request("GET", "/v1/sharing/inbox", 200, undefined, guest);
    expect(inbox.json().trips).toContainEqual(expect.objectContaining({ shareId, name: "Goa weekend" }));
  } finally {
    await app.close();
    await fixture.close();
  }
}, 30000);
