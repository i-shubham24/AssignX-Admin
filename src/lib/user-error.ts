/**
 * Maps errors into safe operator copy without exposing stack traces, internal ids,
 * or backend system details.
 */

export interface AdminError extends Error {
  status?: number;
  code?: string;
}

export const NOT_CONNECTED_STATUS = 501;

export function adminError(message: string, status?: number, code?: string): AdminError {
  const err = new Error(`ADMINX: ${message}`) as AdminError;
  err.name = "AdminError";
  if (typeof status === "number" && Number.isFinite(status)) err.status = status;
  if (code) err.code = code;
  return err;
}

export function notConnectedError(): AdminError {
  return adminError("This endpoint is not connected yet.", NOT_CONNECTED_STATUS, "NOT_CONNECTED");
}

export function getErrorStatus(cause: unknown): number | undefined {
  if (!cause || typeof cause !== "object") return undefined;
  const status = (cause as { status?: unknown }).status;
  return typeof status === "number" && Number.isFinite(status) ? status : undefined;
}

export function isNotConnected(cause: unknown): boolean {
  return getErrorStatus(cause) === NOT_CONNECTED_STATUS;
}

export function isMissingRouteMessage(message: string | undefined): boolean {
  return typeof message === "string" && /^Cannot (GET|POST|PUT|PATCH|DELETE) \//.test(message);
}

export function toUserError(cause: unknown, fallback: string): string {
  const raw = cause instanceof Error ? cause.message : "";
  if (import.meta.env.DEV && raw) {
    console.warn("[adminx] error detail:", raw);
  }
  const lowered = raw.toLowerCase();
  if (!lowered) return fallback;

  if (/failed to fetch|networkerror|network request failed|load failed/.test(lowered)) {
    return "Could not reach the server. Check your connection and try again.";
  }
  if (/too many|rate limit|rate-limit|\b429\b/.test(lowered)) {
    const retry = raw.match(/retry[- ]after[^\d]*(\d+)/i)?.[1];
    return retry ? `Too many requests. Try again in ${retry} seconds.` : "Too many requests. Wait a moment and try again.";
  }
  if (/otp|token has expired|invalid token/.test(lowered)) {
    return "That code is invalid or expired. Request a new one.";
  }
  if (/not signed in|jwt|not authenticated|unauthorized/.test(lowered)) {
    return "Your session expired. Sign in again to continue.";
  }
  if (raw.startsWith("ADMINX:")) {
    return raw.slice("ADMINX:".length).trim();
  }
  return fallback;
}
