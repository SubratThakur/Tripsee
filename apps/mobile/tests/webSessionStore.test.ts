import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { config } = vi.hoisted(() => ({ config: { baseUrl: "https://tripsee.test/v1" } }));
vi.mock("../src/api/config", () => ({ API_CONFIG: config }));

const session = {
  userId: "2f15659c-48c3-4b2b-85e6-d096f030bdd4",
  token: "ab".repeat(32),
  user: { fullName: "Taylor", authMode: "google" as const },
  preferences: { currency: "USD" as const, publicProfile: false, pushNotifications: false },
};

function openTab(entries = new Map<string, string>()) {
  vi.stubGlobal("window", { sessionStorage: {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  } });
  return entries;
}

async function reload() {
  vi.resetModules();
  return import("../src/startup/sessionStore.web");
}

beforeEach(() => {
  config.baseUrl = "https://tripsee.test/v1";
  openTab();
});

afterEach(() => vi.unstubAllGlobals());

test("the same tab restores only the credential and logout removes it", async () => {
  const entries = openTab();
  await (await reload()).rememberSession(session);
  expect([...entries.values()].map(value => JSON.parse(value))).toEqual([
    { baseUrl: config.baseUrl, userId: session.userId, token: session.token },
  ]);
  const reopened = await reload();
  expect(await reopened.readSession()).toMatchObject({ token: session.token });
  await reopened.forgetSession();
  expect(entries.size).toBe(0);
  expect(await (await reload()).readSession()).toBeUndefined();
});

test("a different API or browser tab cannot restore the credential", async () => {
  const active = await reload();
  await active.rememberSession(session);
  config.baseUrl = "https://other.test/v1";
  expect(await active.readSession()).toBeUndefined();
  config.baseUrl = "https://tripsee.test/v1";
  openTab();
  expect(await (await reload()).readSession()).toBeUndefined();
});

test("browsers that block storage can still sign in and out in memory", async () => {
  vi.stubGlobal("window", { get sessionStorage() { throw new Error("Storage blocked"); } });
  const active = await reload();
  await expect(active.rememberSession(session)).rejects.toThrow("Storage blocked");
  expect(await active.readSession()).toMatchObject({ token: session.token });
  await active.forgetSession();
  expect(await active.readSession()).toBeUndefined();
});
