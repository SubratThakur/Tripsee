import { z } from "zod";
import { API_CONFIG } from "../api/config";
import type { AccountSession } from "../api/tripsApi";

const key = "tripsee.web-session.v1";
const savedSession = z.object({
  baseUrl: z.string(),
  userId: z.uuid(),
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
let current: z.infer<typeof savedSession> | undefined;
let savedInTab = false;

export async function readSession() {
  if (current?.baseUrl === API_CONFIG.baseUrl) return current;
  // Same-tab reloads can recover the credential. Startup verifies it with the API.
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return;
    const result = savedSession.safeParse(JSON.parse(raw));
    if (result.success && result.data.baseUrl === API_CONFIG.baseUrl) {
      savedInTab = true;
      return result.data;
    }
  } catch { return; }
}

export async function rememberSession({ token, userId }: AccountSession) {
  current = { baseUrl: API_CONFIG.baseUrl, token, userId };
  window.sessionStorage.setItem(key, JSON.stringify(current));
  savedInTab = true;
}

export async function forgetSession() {
  current = undefined;
  try {
    window.sessionStorage.removeItem(key);
    savedInTab = false;
  } catch (error) {
    if (savedInTab) throw error;
  }
}
