import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import type { Trip } from "@tripsee/shared";
import { API_CONFIG, setAuthToken } from "../../mobile/src/api/config";
import { sharingApi } from "../../mobile/src/api/sharing";
import { tripsApi } from "../../mobile/src/api/tripsApi";
import { pullChanges } from "../../mobile/src/sync/syncService";
import { startFixture } from "./fixture.js";

test("unchanged pulls are bodyless and cannot mask edits, deletes, session switches or logout", async () => {
  const fixture = await startFixture();
  const original = { ...API_CONFIG };
  try {
    API_CONFIG.baseUrl = await fixture.app.listen({ host: "127.0.0.1", port: 0 }) + "/v1";
    API_CONFIG.enabled = true;
    const owner = await fixture.register("owner@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550123");
    const guest = await fixture.register("guest@example.test", randomUUID(), "Lee", "Prefer not to say", "+12025550123");
    setAuthToken(owner.token);
    const remaining = async (token: string) => {
      const response = await fixture.app.inject({
        method: "GET", url: "/v1/sync/changes", headers: { authorization: "Bearer " + token },
      });
      expect(response.statusCode).toBe(200);
      return Number(response.headers["x-ratelimit-remaining"]);
    };
    // Same IP, independent per-account quotas, including across repeated calls.
    expect(await remaining(owner.token)).toBe(299);
    expect(await remaining(owner.token)).toBe(298);
    expect(await remaining(guest.token)).toBe(299);
    const empty = await pullChanges();
    expect(empty?.etag).toBeDefined();
    setAuthToken(guest.token);
    expect((await pullChanges(empty?.etag))?.changes.trips).toEqual([]);

    setAuthToken(owner.token);
    const now = new Date().toISOString();
    const trips = Array.from({ length: 10 }, (_, i): Trip => ({
      id: "trip-" + i, name: "Japan", destination: "Kyoto", visibility: "private", travelers: 2,
      createdBy: "Lee", createdAt: now, likedBy: [], comments: [], members: [], polls: [], tripExpenses: [], media: [],
      activities: Array.from({ length: 20 }, (_, j) => ({
        id: "activity-" + j, title: "Walk", day: j + 1, category: "Activity", status: "planned",
      })),
    }));
    await tripsApi.pushMutations(trips.map(data => ({
      id: data.id, entity: "trip", entityId: data.id, op: "upsert", data, updatedAt: now,
    })));
    const fresh = await pullChanges(empty?.etag);
    if (!fresh?.etag) throw new Error("Missing sync validator");
    expect(fresh.changes.trips).toHaveLength(10);
    expect(await pullChanges(fresh.etag)).toBeUndefined();
    expect((await tripsApi.pullChanges()).trips).toHaveLength(10);

    const url = API_CONFIG.baseUrl + "/sync/changes";
    const headers = { Authorization: "Bearer " + owner.token };
    const full = await fetch(url, { headers });
    const unchanged = await fetch(url, { headers: { ...headers, "If-None-Match": fresh.etag } });
    expect(full.status).toBe(200);
    expect(unchanged.status).toBe(304);
    expect(unchanged.headers.get("etag")).toBe(fresh.etag);
    expect(unchanged.headers.get("cache-control")).toContain("no-store");
    expect(unchanged.headers.get("vary")).toContain("Authorization");
    const before = (await full.arrayBuffer()).byteLength;
    const after = (await unchanged.arrayBuffer()).byteLength;
    expect(before).toBeGreaterThan(0);
    expect(after).toBe(0);
    console.info("Sync HTTP response body bytes", { before, after });

    const shareId = fresh.changes.revisions?.find(row => row.id === "trip-0")?.shareId;
    if (!shareId) throw new Error("Missing share ID");
    const { token } = await sharingApi.invite(shareId, { role: "traveler" });
    setAuthToken(guest.token);
    expect((await pullChanges(fresh.etag))?.changes.trips).toEqual([]);
    await sharingApi.accept({ token });
    const view = await sharingApi.view(shareId);
    await sharingApi.save(shareId, view.revision, { ...view.trip, activities: [] });
    setAuthToken(owner.token);
    const changed = await pullChanges(fresh.etag);
    expect(changed?.changes.trips.find(t => t.id === "trip-0")?.activities).toEqual([]);
    expect(changed?.etag).not.toBe(fresh.etag);

    await tripsApi.pushMutations([{
      id: "delete", entity: "trip", entityId: "trip-0", op: "delete", updatedAt: new Date().toISOString(),
    }]);
    const removed = await pullChanges(changed?.etag);
    expect(removed?.changes.deletedTripIds).toEqual(["trip-0"]);
    expect(await pullChanges(removed?.etag)).toBeUndefined();
    await tripsApi.logout();
    await expect(pullChanges(removed?.etag)).rejects.toMatchObject({ status: 401 });
  } finally {
    setAuthToken(null);
    Object.assign(API_CONFIG, original);
    await fixture.close();
  }
}, 30000);
