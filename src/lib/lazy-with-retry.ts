import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const RELOAD_KEY = "assignx.adminx.chunk-reload";
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String((err as { message?: string } | null)?.message ?? err ?? "");
  return (
    message.includes("Failed to fetch dynamically imported module") ||
    message.includes("Expected a JavaScript-or-Wasm module script") ||
    message.includes("Importing a module script failed") ||
    message.includes("error loading dynamically imported module") ||
    message.includes("Loading chunk")
  );
}

/**
 * After a deploy, an open tab may ask for a chunk that no longer exists. Reload once to pick up
 * the new build. A cooldown stops reload loops.
 */
export function reloadPageForNewDeploy(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    const now = Date.now();
    if (now - last <= RELOAD_COOLDOWN_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    // Storage blocked: reload anyway, once per page life.
  }
  window.location.reload();
  return true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isChunkLoadError(error) && reloadPageForNewDeploy()) {
        // Stay on the suspense fallback while the page reloads.
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}
