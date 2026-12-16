export type DemoDb = typeof import("./db");

/**
 * The only way app code reaches the demo store. In a REST build `__ADMINX_DEMO__` is the
 * literal `false`, so the bundler removes the import and no demo chunk is emitted.
 */
export function loadDemoDb(): Promise<DemoDb> {
  if (!__ADMINX_DEMO__) {
    return Promise.reject(new Error("ADMINX: the demo store is not part of this build."));
  }
  return import("./db");
}
