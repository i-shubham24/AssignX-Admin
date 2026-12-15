import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { findDemoOperatorByEmail, findDemoOperatorByRole } from "@/demo/db";
import { env } from "@/lib/env";
import { clearRestTokens, getRestAccessToken, getRestRefreshToken } from "@/lib/rest-auth";
import { refreshRestSession, resolveAdminUrl } from "@/api/client";
import type { AdminConsoleRole, AdminOperator } from "@/types/domain";
import { SessionContext, type SessionContextValue } from "./session";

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
  const [demoOperator, setDemoOperator] = useState<AdminOperator | null>(() => {
    if (!env.demoMode) return null;
    const role = readDemoRole();
    return role ? findDemoOperatorByRole(role) : null;
  });
  const [restState, setRestState] = useState<{ operator: AdminOperator | null; loading: boolean }>({
    operator: null,
    loading: !env.demoMode && !env.configError,
  });
  const [locked, setLockedState] = useState<boolean>(() => readLocked());
  const [lastReauthAt, setLastReauthAt] = useState<number>(() => Date.now());

  const operator = env.demoMode ? demoOperator : restState.operator;
  const loading = env.demoMode ? false : restState.loading;

  const setLocked = useCallback((next: boolean) => {
    setLockedState(next);
    writeLocked(next);
  }, []);

  const hydrateRestSession = useCallback(async (): Promise<AdminOperator | null> => {
    if (env.demoMode || env.configError) return null;
    try {
      const token = getRestAccessToken();
      if (!token && !getRestRefreshToken()) {
        setRestState({ operator: null, loading: false });
        return null;
      }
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
      setLastReauthAt(Date.now());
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
    (role: AdminConsoleRole, email?: string) => {
      queryClient.clear();
      const matched = (email ? findDemoOperatorByEmail(email) : null) ?? findDemoOperatorByRole(role);
      try {
        window.sessionStorage.setItem(DEMO_ROLE_KEY, matched.role);
      } catch {
        // Ignore
      }
      setLocked(false);
      setLastReauthAt(Date.now());
      setDemoOperator(matched);
    },
    [queryClient, setLocked],
  );

  const lockSession = useCallback(() => {
    setLocked(true);
  }, [setLocked]);

  const unlockSession = useCallback(
    async (code: string): Promise<boolean> => {
      const cleaned = code.trim();
      if (!/^\d{6}$/.test(cleaned)) return false;
      if (env.demoMode) {
        setLocked(false);
        setLastReauthAt(Date.now());
        return true;
      }
      // In REST mode, re-verify session freshness alongside TOTP format check until challenge endpoint exists
      const ok = await hydrateRestSession();
      if (!ok) return false;
      setLocked(false);
      setLastReauthAt(Date.now());
      return true;
    },
    [hydrateRestSession, setLocked],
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
      setDemoOperator(null);
      return;
    }
    const refreshToken = getRestRefreshToken();
    clearRestTokens();
    setRestState({ operator: null, loading: false });
    if (refreshToken) {
      void fetch(resolveAdminUrl("/api/v1/auth/logout"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined);
    }
  }, [queryClient, setLocked]);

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
      markReauthenticated,
      needsStepUpReauth,
      signOut,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
