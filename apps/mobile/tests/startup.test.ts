import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { API_CONFIG, getAuthToken } from "../src/api/config";
import { checkStartup } from "../src/startup/checkStartup";
import { forgetSession, readSession, rememberSession } from "../src/startup/sessionStore";

const { local, secure, readSecure, removeLocal, removeSecure } = vi.hoisted(() => {
  const local = new Map<string, string>();
  const secure = new Map<string, string>();
  return {
    local, secure,
    readSecure: vi.fn(async (key: string) => secure.get(key)),
    removeLocal: vi.fn(async (key: string) => local.delete(key)),
    removeSecure: vi.fn(async (key: string) => secure.delete(key)),
  };
});

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => local.get(key),
  setItem: async (key: string, value: string) => local.set(key, value),
  removeItem: removeLocal,
} }));
vi.mock("expo-crypto", () => ({ getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)) }));
vi.mock("expo-file-system", () => ({
  Paths: { cache: "cache" },
  File: class { exists = false; },
}));
vi.mock("expo-secure-store", () => ({
  getItemAsync: readSecure,
  setItemAsync: async (key: string, value: string) => secure.set(key, value),
  deleteItemAsync: removeSecure,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
}));

const api = "https://tripsee.test/v1";
const config = { ...API_CONFIG };
const profile = {
  userId: "2f15659c-48c3-4b2b-85e6-d096f030bdd4",
  user: { fullName: "Taylor", authMode: "email" as const },
  preferences: { currency: "USD" as const, publicProfile: false, pushNotifications: false },
};
const session = { ...profile, token: "ab".repeat(32) };
const request = vi.fn();
function start(seen = false, online = true) {
  return checkStartup(seen, new AbortController().signal, Promise.resolve(online));
}

beforeEach(() => {
  Object.assign(API_CONFIG, { enabled: true, baseUrl: api });
  vi.stubGlobal("fetch", request);
});

afterEach(() => {
  Object.assign(API_CONFIG, config);
  local.clear();
  secure.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("demo opens without a server or secure storage", async () => {
  API_CONFIG.enabled = false;
  expect(await start(false, false)).toEqual({ kind: "demo" });
  expect(request).not.toHaveBeenCalled();
  expect(readSecure).not.toHaveBeenCalled();
});

test("readiness directs new and returning signed-out users to different screens", async () => {
  request.mockImplementation(async () => Response.json({ ok: true }));
  expect(await start()).toEqual({ kind: "welcome" });
  expect(await start(true)).toEqual({ kind: "login" });
  expect(request).toHaveBeenCalledWith("https://tripsee.test/health", { signal: expect.any(AbortSignal) });
});

test("a captive portal is not a successful readiness response", async () => {
  request.mockResolvedValue(new Response("<html>Sign in</html>"));
  expect(await start()).toEqual({ kind: "unavailable" });
});

test("only a verified session can open the account, without a redundant health request", async () => {
  await rememberSession(session);
  expect(JSON.stringify([...local])).not.toContain(session.token);
  request.mockResolvedValue(Response.json(profile));
  expect(await start()).toEqual({ kind: "ready", session });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(api + "/me", expect.objectContaining({
    headers: { Authorization: "Bearer " + session.token },
  }));
  expect(getAuthToken()).toBeNull();
});

test("a credential cannot cross installations or API environments", async () => {
  await rememberSession(session);
  API_CONFIG.baseUrl = "https://other.test/v1";
  expect(await readSession()).toBeUndefined();
  API_CONFIG.baseUrl = api;
  local.clear();
  expect(await readSession()).toBeUndefined();
  expect(readSecure).not.toHaveBeenCalled();
});

test("a different profile or unreadable storage never opens private trips", async () => {
  await rememberSession(session);
  request.mockResolvedValue(Response.json({ ...profile, userId: "213ab15c-4753-4207-bb99-a7608dda56bc" }));
  expect(await start()).toEqual({ kind: "storage" });
  readSecure.mockRejectedValueOnce(new Error("locked"));
  expect(await start()).toEqual({ kind: "storage" });
  expect(request).toHaveBeenCalledTimes(1);
});

test.each(["{}", "Unauthorized"])("a 401 clears the saved credential even with a non-JSON response (%s)", async body => {
  await rememberSession(session);
  request.mockResolvedValue(new Response(body, { status: 401 }));
  expect(await start()).toEqual({ kind: "login", expired: true });
  expect(secure.size).toBe(0);
  expect(local.size).toBe(0);
});

test("disconnections and service failures preserve the session for retry", async () => {
  await rememberSession(session);
  request.mockRejectedValueOnce(new Error("Disconnected"))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json(profile));
  expect(await start(true, false)).toEqual({ kind: "offline" });
  expect(await start(true)).toEqual({ kind: "unavailable" });
  expect(await start(true)).toEqual({ kind: "ready", session });
});

test("logout prevents restoration even when one store fails to clear", async () => {
  await rememberSession(session);
  removeSecure.mockRejectedValueOnce(new Error("locked"));
  await forgetSession();
  expect(await readSession()).toBeUndefined();
  await rememberSession(session);
  removeLocal.mockRejectedValueOnce(new Error("busy"));
  await forgetSession();
  expect(await readSession()).toBeUndefined();
});

test("a timed-out attempt cannot remove a saved session on a late 401", async () => {
  await rememberSession(session);
  const controller = new AbortController();
  request.mockImplementationOnce(async () => {
    controller.abort();
    return Response.json({}, { status: 401 });
  });
  await checkStartup(true, controller.signal, Promise.resolve(true));
  expect(await readSession()).toMatchObject({ token: session.token });
});

test("if both stores fail, logout reports the problem and can be retried", async () => {
  await rememberSession(session);
  removeSecure.mockRejectedValueOnce(new Error("locked"));
  removeLocal.mockRejectedValueOnce(new Error("busy"));
  await expect(forgetSession()).rejects.toThrow("Unable to clear");
  await forgetSession();
  expect(await readSession()).toBeUndefined();
});
