import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { loadDemoDb } from "@/demo/load";
import { env } from "@/lib/env";
import { clearRestTokens, getRestAccessToken, getRestRefreshToken, setStepUpToken } from "@/lib/rest-auth";
import { isMissingRouteMessage } from "@/lib/user-error";
import { toast } from "sonner";
import {
  buildAdminHeaders,
  onSessionExpired,
  refreshRestSession,
  requestTimeoutSignal,
  resolveAdminUrl,
} from "@/api/client";
import type { AdminConsoleRole, AdminOperator } from "@/types/domain";
import { SessionContext, type SessionContextValue, type StepUpResult } from "./session";

/** 15-minute idle timeout (PRD section 5 / security rules). */
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
/** Step-up re-auth validity window (5 minutes) before money/role/ban/PII actions. */
export const REAUTH_WINDOW_MS = 5 * 60 * 1000;

const DEMO_ROLE_KEY = "assignx.adminx.demo-role";
const LOCK_KEY = "assignx.adminx.locked";

function readDemoRole(): AdminConsoleRole | null {
  try {
    const raw = window.sessionStorage.getItem(DEMO_ROLE_KEY);
    return raw === "FOUNDER" || raw === "ADMIN" ? raw : null;
  } catch {
    return null;
  }
}

function readLocked(): boolean {
  try {
    return window.sessionStorage.getItem(LOCK_KEY) === "1";
  } catch {
    return false;
  }
}

function writeLocked(next: boolean): void {
  try {
    if (next) window.sessionStorage.setItem(LOCK_KEY, "1");
    else window.sessionStorage.removeItem(LOCK_KEY);
  } catch {
    // Ignore restricted storage
  }
}

function toAdminOperator(raw: Record<string, unknown>): AdminOperator | null {
  const candidate =
    raw.user && typeof raw.user === "object" ? (raw.user as Record<string, unknown>) : raw;
  const roleRaw = typeof candidate.role === "string" ? candidate.role.toUpperCase() : "";
  if (roleRaw !== "FOUNDER" && roleRaw !== "ADMIN") return null;
  const id = typeof candidate.id === "string" ? candidate.id : "";
  const email = typeof candidate.email === "string" ? candidate.email : "";
  if (!id || !email) return null;
  const fullName =
    (typeof candidate.fullName === "string" && candidate.fullName) ||
    (typeof candidate.full_name === "string" && candidate.full_name) ||
    email;
  return {
    id,
    email,
    phoneE164: typeof candidate.phoneE164 === "string" ? candidate.phoneE164 : "",
    fullName,
    role: roleRaw,
    status: "active",
    twoFactorEnabled: Boolean(candidate.twoFactorEnabled ?? true),
    joinedAt: typeof candidate.createdAt === "string" ? candidate.createdAt : new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
  };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [demoState, setDemoState] = useState<{ operator: AdminOperator | null; loading: boolean }>(() => ({
    operator: null,
    loading: env.demoMode && readDemoRole() !== null,
  }));
  const [restState, setRestState] = useState<{ operator: AdminOperator | null; loading: boolean }>({
    operator: null,
    loading: !env.demoMode && !env.configError,
  });
  const [locked, setLockedState] = useState<boolean>(() => readLocked());
  // Zero means "never verified in this page load": a restored session must step up again.
  const [lastReauthAt, setLastReauthAt] = useState<number>(0);

  const operator = env.demoMode ? demoState.operator : restState.operator;
  const loading = env.demoMode ? demoState.loading : restState.loading;

  // Demo only: restore the signed-in demo operator after a reload.
  useEffect(() => {
    if (!env.demoMode) return;
    const role = readDemoRole();
    if (!role) return;
    let cancelled = false;
    void loadDemoDb().then((db) => {
      if (!cancelled) setDemoState({ operator: db.findDemoOperatorByRole(role), loading: false });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLocked = useCallback((next: boolean) => {
    setLockedState(next);
    writeLocked(next);
  }, []);

  const hydrateRestSession = useCallback(async (): Promise<AdminOperator | null> => {
    if (env.demoMode || env.configError) return null;
    try {
      // Always ask the server: with HTTP-only cookies there may be a session and no stored token.
      const token = getRestAccessToken();
      const fetchMe = (access: string | null) =>
        fetch(resolveAdminUrl("/api/v1/auth/me"), {
          headers: {
            Accept: "application/json",
            ...(access ? { Authorization: `Bearer ${access}` } : {}),
          },
          credentials: "include",
        });

      let res = await fetchMe(token);
      if (res.status === 401 && (await refreshRestSession())) {
        res = await fetchMe(getRestAccessToken());
      }
      if (!res.ok) {
        if (res.status === 401) clearRestTokens();
        setRestState({ operator: null, loading: false });
        return null;
      }
      const data = (await res.json()) as Record<string, unknown>;
      const op = toAdminOperator(data);
      if (!op) {
        clearRestTokens();
        setRestState({ operator: null, loading: false });
        return null;
      }
      setRestState({ operator: op, loading: false });
      return op;
    } catch {
      setRestState({ operator: null, loading: false });
      return null;
    }
  }, []);

  useEffect(() => {
    if (!env.demoMode && !env.configError) {
      void hydrateRestSession();
    }
  }, [hydrateRestSession]);

  // 15-minute idle lock listener (resilient to background tab throttling / OS sleep)
  useEffect(() => {
    if (!operator || locked) return;
    let lastActivityAt = Date.now();
    let timer = window.setTimeout(() => setLocked(true), IDLE_TIMEOUT_MS);

    const checkExpiry = () => {
      if (Date.now() - lastActivityAt >= IDLE_TIMEOUT_MS) {
        setLocked(true);
        return true;
      }
      return false;
    };

    const resetTimer = () => {
      lastActivityAt = Date.now();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLocked(true), IDLE_TIMEOUT_MS);
    };

    const onVisibilityOrFocus = () => {
      if (!checkExpiry()) {
        const remaining = Math.max(1000, IDLE_TIMEOUT_MS - (Date.now() - lastActivityAt));
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setLocked(true), remaining);
      }
    };

    const intervalId = window.setInterval(checkExpiry, 30_000);
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "scroll"];
    for (const ev of events) window.addEventListener(ev, resetTimer, { passive: true });
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(intervalId);
      for (const ev of events) window.removeEventListener(ev, resetTimer);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [operator, locked, setLocked]);

  const signInDemo = useCallback(
    async (role: AdminConsoleRole, email?: string) => {
      queryClient.clear();
      const db = await loadDemoDb();
      const matched = (email ? db.findDemoOperatorByEmail(email) : null) ?? db.findDemoOperatorByRole(role);
      try {
        window.sessionStorage.setItem(DEMO_ROLE_KEY, matched.role);
      } catch {
        // Ignore
      }
      setLocked(false);
      setLastReauthAt(Date.now());
      setDemoState({ operator: matched, loading: false });
    },
    [queryClient, setLocked],
  );

  const lockSession = useCallback(() => {
    setLocked(true);
  }, [setLocked]);

  /**
   * Checks an authenticator code with the server and, on success, keeps the returned
   * step-up token in memory. Fails closed: if the server can't check codes, the action stays blocked.
   */
  const verifyStepUp = useCallback(async (code: string): Promise<StepUpResult> => {
    const cleaned = code.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      return { ok: false, message: "Enter the 6-digit code from your authenticator app." };
    }
    if (env.demoMode) {
      setLastReauthAt(Date.now());
      return { ok: true };
    }
    try {
      const send = () =>
        fetch(resolveAdminUrl("/api/v1/auth/2fa/step-up"), {
          method: "POST",
          headers: buildAdminHeaders(undefined, "POST"),
          credentials: "include",
          signal: requestTimeoutSignal(15_000),
          body: JSON.stringify({ code: cleaned }),
        });
      let res = await send();
      // An expired access token also returns 401: refresh once so it isn't reported as a wrong code.
      if (res.status === 401 && (await refreshRestSession())) res = await send();
      const data = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
        stepUpToken?: string;
        expiresInSeconds?: number;
      };
      const message = Array.isArray(data.message) ? data.message.join(". ") : data.message;
      if (res.status === 404 && isMissingRouteMessage(message)) {
        return {
          ok: false,
          message: "The server can't check authenticator codes for this step yet, so this action is blocked.",
        };
      }
      if (res.status === 429) {
        return { ok: false, message: "Too many attempts. Wait a minute and try again." };
      }
      if (!res.ok) {
        return { ok: false, message: "That code didn't work. Enter the current code from your authenticator app." };
      }
      if (data.stepUpToken) setStepUpToken(data.stepUpToken, data.expiresInSeconds ?? 300);
      setLastReauthAt(Date.now());
      return { ok: true };
    } catch {
      return { ok: false, message: "Could not reach the server. Check your connection and try again." };
    }
  }, []);

  const unlockSession = useCallback(
    async (code: string): Promise<StepUpResult> => {
      const result = await verifyStepUp(code);
      if (result.ok) setLocked(false);
      return result;
    },
    [verifyStepUp, setLocked],
  );

  const markReauthenticated = useCallback(() => {
    setLastReauthAt(Date.now());
  }, []);

  const needsStepUpReauth = useCallback(() => {
    return Date.now() - lastReauthAt > REAUTH_WINDOW_MS;
  }, [lastReauthAt]);

  const signOut = useCallback(() => {
    queryClient.clear();
    setLocked(false);
    try {
      window.sessionStorage.removeItem(DEMO_ROLE_KEY);
    } catch {
      // Ignore
    }
    if (env.demoMode) {
      setDemoState({ operator: null, loading: false });
      return;
    }
    const refreshToken = getRestRefreshToken();
    // Build headers before clearing tokens so the logout call is authenticated.
    const headers = buildAdminHeaders(undefined, "POST");
    clearRestTokens();
    setRestState({ operator: null, loading: false });
    // Always call logout: a cookie session has no stored refresh token but still needs revoking.
    void fetch(resolveAdminUrl("/api/v1/auth/logout"), {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    }).catch(() => undefined);
  }, [queryClient, setLocked]);

  // An unrecoverable 401 anywhere ends the session. The route guard then sends the operator to
  // sign-in and keeps the page they were on, so they come back to it after signing in.
  useEffect(
    () =>
      onSessionExpired(() => {
        if (!operator) return;
        toast.error("Your session has ended. Sign in again.", { id: "session-expired" });
        queryClient.clear();
        setLocked(false);
        if (env.demoMode) {
          try {
            window.sessionStorage.removeItem(DEMO_ROLE_KEY);
          } catch {
            // Ignore
          }
          setDemoState({ operator: null, loading: false });
          return;
        }
        clearRestTokens();
        setRestState({ operator: null, loading: false });
      }),
    [operator, queryClient, setLocked],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      operator,
      loading,
      locked,
      lastReauthAt,
      signInDemo,
      hydrateRestSession,
      lockSession,
      unlockSession,
      verifyStepUp,
      markReauthenticated,
      needsStepUpReauth,
      signOut,
    }),
    [
      operator,
      loading,
      locked,
      lastReauthAt,
      signInDemo,
      hydrateRestSession,
      lockSession,
      unlockSession,
      verifyStepUp,
      markReauthenticated,
      needsStepUpReauth,
      signOut,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
