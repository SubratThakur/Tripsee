import { account } from "@tripsee/shared";
import { ApiError, apiFetch } from "../api/client";
import { API_CONFIG, IS_BROWSER } from "../api/config";
import type { AccountSession } from "../api/tripsApi";
import { forgetSession, readSession, rememberSession } from "./sessionStore";

export type StartupResult =
  | { kind: "demo" }
  | { kind: "welcome" }
  | { kind: "login"; expired?: boolean }
  | { kind: "ready"; session: AccountSession }
  | { kind: "offline" | "unavailable" | "storage" };

export async function checkStartup(
  welcomeSeen: boolean, signal: AbortSignal, network: Promise<boolean | undefined>
): Promise<StartupResult> {
  if (!API_CONFIG.enabled) return { kind: "demo" };
  let saved;
  try {
    saved = await readSession();
  } catch {
    return { kind: "storage" };
  }

  try {
    // Probe the actual service. Device connectivity alone cannot distinguish
    // a captive portal from internet access, or a working local development API.
    if (!saved) {
      const url = API_CONFIG.baseUrl.replace(/\/v1$/, "") + "/health";
      const response = await fetch(url, { signal });
      if (!response.ok || (await response.json())?.ok !== true) return { kind: "unavailable" };
      return welcomeSeen ? { kind: "login" } : { kind: "welcome" };
    }
    const profile = account.parse(await apiFetch("/me", { signal, token: saved.token }));
    if (profile.userId !== saved.userId) return { kind: "storage" };
    const session = { ...profile, token: saved.token };
    // Upgrade sessions from before encrypted offline trips were available.
    if (!IS_BROWSER && !saved.offlineKey && !signal.aborted) await rememberSession(session).catch(() => {});
    return { kind: "ready", session };
  } catch (error) {
    if (saved && error instanceof ApiError && error.status === 401 && !signal.aborted) {
      try { await forgetSession(); } catch { return { kind: "storage" }; }
      return { kind: "login", expired: true };
    }
    if (error instanceof ApiError && error.status === 403) return { kind: "storage" };
    return { kind: (await network) === false ? "offline" : "unavailable" };
  }
}
