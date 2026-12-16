import { createContext, useContext } from "react";
import type { AdminConsoleRole, AdminOperator } from "@/types/domain";

export type StepUpResult = { ok: true } | { ok: false; message: string };

export interface SessionContextValue {
  operator: AdminOperator | null;
  loading: boolean;
  locked: boolean;
  lastReauthAt: number;
  signInDemo: (role: AdminConsoleRole, email?: string) => Promise<void>;
  hydrateRestSession: () => Promise<AdminOperator | null>;
  lockSession: () => void;
  /** Server-checked authenticator code. Unlocks only when the server accepts it. */
  unlockSession: (code: string) => Promise<StepUpResult>;
  /** Server-checked authenticator code before a sensitive action. Fails closed. */
  verifyStepUp: (code: string) => Promise<StepUpResult>;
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
