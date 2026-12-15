import { createContext, useContext } from "react";
import type { AdminConsoleRole, AdminOperator } from "@/types/domain";

export interface SessionContextValue {
  operator: AdminOperator | null;
  loading: boolean;
  locked: boolean;
  lastReauthAt: number;
  signInDemo: (role: AdminConsoleRole, email?: string) => void;
  hydrateRestSession: () => Promise<AdminOperator | null>;
  lockSession: () => void;
  unlockSession: (code: string) => Promise<boolean>;
  markReauthenticated: () => void;
  needsStepUpReauth: () => boolean;
  signOut: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

export function useOperator(): AdminOperator {
  const { operator } = useSession();
  if (!operator) throw new Error("useOperator called while signed out");
  return operator;
}
