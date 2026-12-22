// Expo inlines EXPO_PUBLIC_ variables in the client bundle. Never put secrets here.
const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ?? "";
export const IS_BROWSER = typeof document !== "undefined" && typeof document.location?.href === "string";

export const API_CONFIG = {
  enabled: Boolean(baseUrl),
  baseUrl,
  // Ordered mutation batches (doc: 20-50 ops per request).
  batchSize: 40,
  requestTimeoutMs: 15000,
};

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}
