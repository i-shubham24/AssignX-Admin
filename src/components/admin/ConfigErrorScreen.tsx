import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { env } from "@/lib/env";

export function ConfigErrorScreen() {
  const isPrivileged = Boolean(env.privilegedKeyError);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10 text-ink">
      <section className="pos-card w-full max-w-lg p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <div
            className={
              isPrivileged
                ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger-bg text-danger-ink"
                : "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-bg text-warning-ink"
            }
          >
            {isPrivileged ? <ShieldAlert className="h-5 w-5" aria-hidden="true" /> : <AlertTriangle className="h-5 w-5" aria-hidden="true" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-pos-ink/55">AssignX AdminX</p>
            <h1 className="mt-1 text-xl font-semibold tracking-[-0.025em]">
              {isPrivileged ? "Blocked unsafe client configuration" : "Backend configuration required"}
            </h1>
          </div>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-pos-ink/75">
          {env.configError ?? "This build is failing closed because the NestJS API URL is missing or invalid."}
        </p>
      </section>
    </main>
  );
}

interface BoundaryState {
  hasError: boolean;
}

export class RootErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error("[AdminX ErrorBoundary]", error.message, info.componentStack);
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main role="alert" className="flex min-h-screen items-center justify-center bg-canvas px-4 text-ink">
        <div className="pos-card w-full max-w-md p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-danger-ink">Session interrupted</p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight">Something went wrong</h1>
          <p className="mt-2 text-sm text-pos-ink/70">
            AdminX encountered an unexpected error. Reload the page to restore your session safely.
          </p>
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-pos-ink px-4 py-2 text-sm font-medium text-pos-surface"
            >
              Reload page
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("/")}
              className="rounded-full border border-pos-line px-4 py-2 text-sm font-medium text-pos-ink"
            >
              Return to overview
            </button>
          </div>
        </div>
      </main>
    );
  }
}
