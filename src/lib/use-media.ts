import { useSyncExternalStore } from "react";

/**
 * Tracks a CSS media query. Where matchMedia is unavailable (tests, old browsers)
 * it reports the fallback, which defaults to the wide layout.
 */
export function useMediaQuery(query: string, fallback = true): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => (typeof window === "undefined" || typeof window.matchMedia !== "function" ? fallback : window.matchMedia(query).matches),
    () => fallback,
  );
}

/** True at the md breakpoint (768px) and wider. */
export function useWide(): boolean {
  return useMediaQuery("(min-width: 768px)");
}
