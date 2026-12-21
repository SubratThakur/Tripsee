import { API_CONFIG, getAuthToken } from "./config";

/**
 * Thrown when a request is attempted while the API is disabled.
 * Callers treat this as "backend not ready yet" rather than a failure,
 * so queued mutations are preserved and no error UX is shown.
 */
export class ApiDisabledError extends Error {
  constructor(descriptor: string) {
    super(`[API disabled] ${descriptor}`);
    this.name = "ApiDisabledError";
  }
}

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type SessionEvent = { path: string; method: HttpMethod; status: number; data?: unknown };
const observers = new Set<(event: SessionEvent) => void>();

/** Report completed requests only to the session that issued them. Zero means no response. */
export function observeSession(listener: (event: SessionEvent) => void) {
  observers.add(listener);
  return () => { observers.delete(listener); };
}

export type RequestOptions = {
  /** Verify a saved credential before making it the active session. */
  token?: string;
  method?: HttpMethod;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** When true, `body` is sent as-is (FormData) for multipart uploads. */
  multipart?: boolean;
  signal?: AbortSignal;
};

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const base = `${API_CONFIG.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  if (!query) return base;
  const params = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return params ? `${base}?${params}` : base;
}

/**
 * The single choke point for all network I/O.
 *
 * The full request (URL, method, auth header, JSON body, timeout) is
 * constructed here so the integration is complete. When the API is
 * disabled we throw `ApiDisabledError` *before* touching the network.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await request(path, options)).data as T;
}

/** The caller owns the validator and already has the state it represents. */
export async function conditionalGet(path: string, etag?: string) {
  const response = await request(path, {}, etag);
  if (response.status !== 304) return response;
  if (!etag || etag !== response.etag) throw new ApiError(304, "Unexpected validator");
  return undefined;
}

async function request(path: string, options: RequestOptions, etag?: string) {
  const method = options.method ?? "GET";
  const url = buildUrl(path, options.query);

  if (!API_CONFIG.enabled) {
    throw new ApiDisabledError(`${method} ${url}`);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_CONFIG.requestTimeoutMs);
  const token = options.token ?? getAuthToken();

  const listeners = [...observers];
  function report(status: number, data?: unknown) {
    if (token && token === getAuthToken() && !options.signal?.aborted) {
      for (const listener of listeners) {
        if (observers.has(listener)) listener({ path, method, status, data });
      }
    }
  }

  const headers: Record<string, string> = {};
  if (etag) headers["If-None-Match"] = etag;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!options.multipart && options.body !== undefined) headers["Content-Type"] = "application/json";

  try {
    const response = await fetch(url, {
      method,
      headers,
      signal: options.signal ?? controller.signal,
      body:
        options.body === undefined
          ? undefined
          : options.multipart
          ? (options.body as BodyInit)
          : JSON.stringify(options.body),
    });

    if (!response.ok) report(response.status);
    const text = await response.text();
    let data: unknown;
    try {
      if (text) data = JSON.parse(text);
    } catch (error) {
      // Preserve a rejection status even when a proxy returns HTML.
      if (response.ok) throw error;
    }

    if (!response.ok && !(etag && response.status === 304)) {
      throw new ApiError(response.status, `Request failed: ${method} ${url}`, data);
    }
    if (response.ok) report(response.status, data);
    return { data, status: response.status, etag: response.headers?.get("etag") ?? undefined };
  } catch (error) {
    if (!(error instanceof ApiError) && !(error instanceof SyntaxError)) report(0);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
