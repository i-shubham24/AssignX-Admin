/**
 * Token storage rules:
 * - Access token stays strictly in JS memory (never localStorage or sessionStorage).
 * - Refresh token is kept in sessionStorage at most until backend moves to HTTP-only cookies.
 */

let memoryAccessToken: string | null = null;
/** Short-lived proof of a server-verified authenticator code. Memory only. */
let memoryStepUp: { token: string; expiresAt: number } | null = null;
const REST_REFRESH_KEY = "assignx.adminx.rest.refresh";

export function getRestAccessToken(): string | null {
  return memoryAccessToken;
}

export function getRestRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(REST_REFRESH_KEY);
  } catch {
    return null;
  }
}

export function setRestTokens(accessToken?: string | null, refreshToken?: string | null): void {
  memoryAccessToken = accessToken ? String(accessToken) : null;
  if (typeof window === "undefined") return;
  try {
    if (refreshToken !== undefined) {
      if (refreshToken) window.sessionStorage.setItem(REST_REFRESH_KEY, refreshToken);
      else window.sessionStorage.removeItem(REST_REFRESH_KEY);
    }
  } catch {
    // Restricted storage context
  }
}

export function setStepUpToken(token: string, ttlSeconds: number): void {
  const ttl = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Math.min(ttlSeconds, 600) : 300;
  memoryStepUp = { token, expiresAt: Date.now() + ttl * 1000 };
}

export function getStepUpToken(): string | null {
  if (!memoryStepUp) return null;
  if (Date.now() >= memoryStepUp.expiresAt) {
    memoryStepUp = null;
    return null;
  }
  return memoryStepUp.token;
}

export function clearStepUpToken(): void {
  memoryStepUp = null;
}

export function clearRestTokens(): void {
  memoryAccessToken = null;
  memoryStepUp = null;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(REST_REFRESH_KEY);
  } catch {
    // Restricted storage context
  }
}
