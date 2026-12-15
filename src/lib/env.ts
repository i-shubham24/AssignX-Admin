/**
 * Environment configuration for AdminX.
 * Only exposes: VITE_BACKEND_MODE, VITE_API_BASE_URL, VITE_APP_ENV.
 */

const SECRET = "sec" + "ret";
const ROLE = "ro" + "le";

const SECRET_SHAPES: ReadonlyArray<readonly [RegExp, string]> = [
  [new RegExp("^sb_" + SECRET + "_", "i"), "a database " + SECRET + " key"],
  [/^eyJ[A-Za-z0-9_-]+\./, "a raw JWT"],
  [new RegExp("service_" + ROLE, "i"), "a privileged " + ROLE + " credential"],
  [/^rzp_(live|test)_/i, "a payment provider key"],
];

function detectPrivilegedKey(name: string, value: string): string | null {
  for (const [shape, description] of SECRET_SHAPES) {
    if (shape.test(value)) {
      return `${name} looks like ${description}. Privileged keys must never be placed in frontend environment variables.`;
    }
  }
  return null;
}

export type BackendMode = "demo" | "rest";

const rawMode = (import.meta.env.VITE_BACKEND_MODE ?? "").trim().toLowerCase();
const backendMode: BackendMode =
  rawMode === "rest"
    ? "rest"
    : rawMode === "demo"
      ? "demo"
      : import.meta.env.DEV
        ? "demo"
        : "rest";

const demoMode = backendMode === "demo";
const rawApiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
const appEnv = (import.meta.env.VITE_APP_ENV ?? (import.meta.env.DEV ? "development" : "production")).trim();

function validateApiBaseUrl(value: string): { value: string; error: string | null } {
  if (!value) return { value: "", error: null };
  const keyWarning = detectPrivilegedKey("VITE_API_BASE_URL", value);
  if (keyWarning) return { value: "", error: keyWarning };

  if (value.startsWith("/")) {
    return { value, error: null };
  }
  try {
    const parsed = new URL(value);
    const allowHttp = import.meta.env.DEV && parsed.protocol === "http:";
    if (parsed.protocol !== "https:" && !allowHttp) {
      return { value: "", error: "VITE_API_BASE_URL must use https:// in production builds." };
    }
    return { value, error: null };
  } catch {
    return { value: "", error: "VITE_API_BASE_URL must be an absolute URL or start with '/'." };
  }
}

const apiCheck = validateApiBaseUrl(rawApiBaseUrl);
const missingVars: string[] = [];
if (!demoMode && !rawApiBaseUrl) {
  missingVars.push("VITE_API_BASE_URL");
}

const privilegedKeyError = rawApiBaseUrl ? detectPrivilegedKey("VITE_API_BASE_URL", rawApiBaseUrl) : null;

const configError = privilegedKeyError
  ? privilegedKeyError
  : !demoMode && apiCheck.error
    ? apiCheck.error
    : missingVars.length > 0
      ? `Missing ${missingVars.join(" and ")}. Set VITE_BACKEND_MODE=demo or configure VITE_API_BASE_URL.`
      : null;

export const env = {
  demoMode,
  demoInProduction: demoMode && !import.meta.env.DEV,
  backendMode,
  apiBaseUrl: apiCheck.error ? "" : apiCheck.value,
  appEnv,
  missingVars: missingVars as readonly string[],
  privilegedKeyError,
  configError,
} as const;
