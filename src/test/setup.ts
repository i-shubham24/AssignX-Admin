import "@testing-library/jest-dom/vitest";
import { beforeEach } from "vitest";
import { resetDemoDb } from "@/demo/db";

// Minimal ResizeObserver mock for Recharts / Radix in jsdom
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;

beforeEach(() => {
  resetDemoDb();
  window.sessionStorage.clear();
  window.localStorage.clear();
});
