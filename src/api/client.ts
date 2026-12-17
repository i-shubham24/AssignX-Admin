import { env } from "@/lib/env";
import {
  clearRestTokens,
  getRestAccessToken,
  getRestRefreshToken,
  getStepUpToken,
  setRestTokens,
} from "@/lib/rest-auth";
import { adminError, isMissingRouteMessage, notConnectedError } from "@/lib/user-error";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface Endpoint {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
}

export interface CallOptions {
  latency?: number;
  body?: unknown;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  /** Reads a successful response that is not plain JSON (a file, or a 202 job ticket). */
  parse?: (res: Response) => Promise<unknown>;
}

export function resolveAdminUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (!env.apiBaseUrl) return path;
  const base = env.apiBaseUrl;
  if (/\/api\/v\d+$/i.test(base)) {
    return `${base}${path.replace(/^\/api(\/v\d+)?(?=\/)/i, "")}`;
  }
  if (/\/api$/i.test(base)) {
    return `${base}${path.replace(/^\/api(?=\/)/i, "")}`;
  }
  return `${base}${path}`;
}

export function requestTimeoutSignal(timeoutMs = 20_000): AbortSignal | undefined {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

/** Double-submit CSRF token, when the backend sets one as a readable cookie. */
export function readCsrfToken(): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  for (const pair of document.cookie.split(";")) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    if (name === "XSRF-TOKEN" || name === "csrf_token" || name === "_csrf") {
      const value = pair.slice(eq + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function buildAdminHeaders(extra?: Record<string, string>, method = "GET"): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...extra,
  };
  const upper = method.toUpperCase();
  if (upper !== "GET" && upper !== "HEAD") {
    headers["X-Requested-With"] = "XMLHttpRequest";
    const csrf = readCsrfToken();
    if (csrf) headers["X-CSRF-Token"] = csrf;
    // Proof of a recent server-checked authenticator code. The server decides whether an action needs it.
    const stepUp = getStepUpToken();
    if (stepUp) headers["X-Step-Up-Token"] = stepUp;
  }
  if (env.backendMode === "rest") {
    const token = getRestAccessToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

/* Session expiry ------------------------------------------------------------ */

type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

/** SessionProvider subscribes here so an unrecoverable 401 signs the operator out (PRD 18.7). */
export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

export function notifySessionExpired(): void {
  for (const l of [...sessionExpiredListeners]) l();
}

let inflightRefresh: Promise<boolean> | null = null;

export async function refreshRestSession(): Promise<boolean> {
  if (inflightRefresh) return inflightRefresh;
  // No stored refresh token is fine: once the backend uses HTTP-only cookies, the cookie carries it.
  const refreshToken = getRestRefreshToken();

  inflightRefresh = (async () => {
    try {
      const res = await fetch(resolveAdminUrl("/api/v1/auth/refresh"), {
        method: "POST",
        headers: buildAdminHeaders(undefined, "POST"),
        credentials: "include",
        signal: requestTimeoutSignal(12_000),
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
      if (!res.ok) {
        clearRestTokens();
        return false;
      }
      const data = (await res.json().catch(() => ({}))) as { accessToken?: string; refreshToken?: string };
      // A cookie session refreshes without returning a token to JS.
      if (data.accessToken) setRestTokens(data.accessToken, data.refreshToken);
      return true;
    } catch {
      return false;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export function newIdempotencyKey(prefix = "ax"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function call<T>(
  endpoint: Endpoint,
  demo: () => T | Promise<T>,
  optionsOrLatency: number | CallOptions = 120,
): Promise<T> {
  const opts: CallOptions = typeof optionsOrLatency === "number" ? { latency: optionsOrLatency } : optionsOrLatency;
  const latency = opts.latency ?? 120;

  if (env.demoMode) {
    if (latency > 0 && import.meta.env.MODE !== "test") await sleep(latency + Math.round(Math.random() * 80));
    try {
      return await demo();
    } catch (err) {
      if (err instanceof Error && err.name === "AdminError" && (err as Error & { status?: number }).status === 401) {
        notifySessionExpired();
      }
      throw err;
    }
  }

  const performFetch = () => {
    const headers = buildAdminHeaders(opts.headers, endpoint.method);
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    return fetch(resolveAdminUrl(endpoint.path), {
      method: endpoint.method,
      headers,
      credentials: "include",
      signal: requestTimeoutSignal(),
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  };

  try {
    let res = await performFetch();
    if (res.status === 401 && (await refreshRestSession())) {
      res = await performFetch();
    }
    if (res.status === 401) {
      // The session could not be refreshed: sign out and go back to sign-in.
      notifySessionExpired();
      throw adminError("Your session has ended. Sign in again.", 401, "SESSION_EXPIRED");
    }

    if (!res.ok) {
      const errJson = (await res.json().catch(() => null)) as { message?: string | string[]; code?: string } | null;
      const msg = Array.isArray(errJson?.message) ? errJson.message.join(". ") : errJson?.message;
      if (res.status === 404 && isMissingRouteMessage(msg)) throw notConnectedError();
      if (endpoint.method === "GET" && (res.status === 404 || res.status === 403)) {
        // NFR-013: resource existence must not be leaked; show 403 and 404 identically on reads.
        throw adminError("Resource not found or unavailable.", 404, "NOT_FOUND");
      }
      if (res.status === 404 || res.status === 403) {
        throw adminError(msg || "Action could not be completed.", res.status, errJson?.code);
      }
      throw adminError(msg || "Request failed.", res.status, errJson?.code);
    }

    if (opts.parse) return (await opts.parse(res)) as T;
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === "AdminError") throw err;
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw adminError("Request timed out.", 408);
    }
    throw adminError("Could not reach the server.");
  }
}

export const GET = (path: string): Endpoint => ({ method: "GET", path });
export const POST = (path: string): Endpoint => ({ method: "POST", path });
export const PUT = (path: string): Endpoint => ({ method: "PUT", path });
export const DELETE = (path: string): Endpoint => ({ method: "DELETE", path });
