import { create } from "zustand";

interface UiState {
  dark: boolean;
  railExpanded: boolean;
  commandOpen: boolean;
  toggleDark: () => void;
  toggleRail: () => void;
  setCommandOpen: (open: boolean) => void;
}

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === "1" || raw === "dark" || raw === "true";
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable
  }
}

export const useUiStore = create<UiState>((set) => ({
  dark: typeof window !== "undefined" ? readBoolPref("assignx.adminx.theme", false) : false,
  railExpanded: typeof window !== "undefined" ? readBoolPref("assignx.adminx.rail", true) : true,
  commandOpen: false,
  toggleDark: () =>
    set((s) => {
      const next = !s.dark;
      writePref("assignx.adminx.theme", next ? "dark" : "light");
      return { dark: next };
    }),
  toggleRail: () =>
    set((s) => {
      const next = !s.railExpanded;
      writePref("assignx.adminx.rail", next ? "1" : "0");
      return { railExpanded: next };
    }),
  setCommandOpen: (open) => set({ commandOpen: open }),
}));
