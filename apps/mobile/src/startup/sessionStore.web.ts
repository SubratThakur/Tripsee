import { API_CONFIG } from "../api/config";
import type { AccountSession } from "../api/tripsApi";

let current: { baseUrl: string; token: string; userId: string } | undefined;

export async function readSession() {
  if (current?.baseUrl === API_CONFIG.baseUrl) return current;
}

// A browser refresh requires sign-in. Keep credentials out of browser storage.
export async function rememberSession({ token, userId }: AccountSession) {
  current = { baseUrl: API_CONFIG.baseUrl, token, userId };
}

export async function forgetSession() {
  current = undefined;
}
