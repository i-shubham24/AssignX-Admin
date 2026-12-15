/**
 * Money is integer minor units with an explicit ISO 4217 code, end to end.
 * Never use floating point arithmetic for money. Formatting divides only at render.
 */

export const CURRENCIES = ["INR", "USD", "GBP", "AUD", "EUR", "AED", "CAD"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Integer minor units: paise for INR, cents for USD, pence for GBP, etc. */
export type Minor = number;

export interface MoneyValue {
  amountMinor: Minor;
  currency: Currency;
  inrEquivalentPaise: Minor;
  fxRateBps?: number;
}

export function toMinor(value: unknown): Minor {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return 0;
    return Math.trunc(value);
  }
  if (typeof value === "string") {
    const cleaned = value.trim();
    if (!/^-?\d+$/.test(cleaned)) {
      const parsed = Number.parseInt(cleaned, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Number.parseInt(cleaned, 10);
    return Number.isSafeInteger(parsed) ? parsed : 0;
  }
  return 0;
}

const LOCALE: Record<Currency, string> = {
  INR: "en-IN",
  USD: "en-US",
  GBP: "en-GB",
  AUD: "en-AU",
  EUR: "en-IE",
  AED: "en-AE",
  CAD: "en-CA",
};

const formatters = new Map<string, Intl.NumberFormat>();

function getFormatter(currency: Currency, decimals: 0 | 2): Intl.NumberFormat {
  const key = `${currency}:${decimals}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(LOCALE[currency], {
      style: "currency",
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(key, fmt);
  }
  return fmt;
}

/**
 * Formats integer minor units without floating-point math before formatting.
 * Splits into whole major integer + exact 2-digit minor remainder using integer math.
 */
export function formatMoney(amount: unknown, currency: Currency = "INR", opts?: { precise?: boolean }): string {
  const minor = toMinor(amount);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const whole = Math.trunc(abs / 100);
  const frac = abs % 100;
  const showDecimals = Boolean(opts?.precise) || frac !== 0;

  if (!showDecimals) {
    return `${sign}${getFormatter(currency, 0).format(whole)}`;
  }

  const base = getFormatter(currency, 0).format(whole);
  const paddedFrac = String(frac).padStart(2, "0");
  return `${sign}${base}.${paddedFrac}`;
}

export function formatInr(paise: unknown, opts?: { precise?: boolean }): string {
  return formatMoney(paise, "INR", opts);
}

/** Compact Indian grouping shorthand for dashboard KPI tiles (e.g. ₹12.4 L, ₹1.24 Cr). */
export function formatInrShort(paise: unknown): string {
  const value = toMinor(paise);
  const sign = value < 0 ? "-" : "";
  const absPaise = Math.abs(value);
  const absRupees = Math.trunc(absPaise / 100);
  if (absRupees >= 10_000_000) {
    const tenths = Math.round(absRupees / 100_000);
    return `${sign}\u20B9${(tenths / 100).toFixed(2)} Cr`;
  }
  if (absRupees >= 100_000) {
    const tenths = Math.round(absRupees / 10_000);
    return `${sign}\u20B9${(tenths / 10).toFixed(1)} L`;
  }
  return formatInr(value);
}

/** Parses major input string (e.g. "12,500.50") into integer minor units using string splitting, never floats. */
export function parseMajorToMinor(input: string): Minor | null {
  const cleaned = input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole = "0", fraction = ""] = cleaned.split(".");
  const minor = Number.parseInt(whole, 10) * 100 + Number.parseInt(fraction.padEnd(2, "0") || "0", 10);
  return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToMajorString(amount: Minor): string {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(amount));
  const whole = Math.trunc(abs / 100);
  const fraction = abs % 100;
  return fraction === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(fraction).padStart(2, "0")}`;
}

export function sumMinor(values: readonly unknown[]): Minor {
  return values.reduce<number>((total, value) => total + toMinor(value), 0);
}

/** Integer percentage of minor units, rounded down to whole minor unit. */
export function percentOf(amount: Minor, percent: number): Minor {
  return Math.floor((Math.trunc(amount) * Math.trunc(percent)) / 100);
}

/** Integer basis-points percentage (e.g., 250 bps = 2.5%), rounded to nearest whole minor unit. */
export function bpsOf(amount: Minor, bps: number): Minor {
  return Math.round((Math.trunc(amount) * Math.trunc(bps)) / 10_000);
}

/** Computes margin% as tenths of a percent integer, formatted cleanly with 1 decimal. */
export function marginPctValue(marginMinor: Minor, revenueMinor: Minor): number {
  if (revenueMinor <= 0) return 0;
  const tenths = Math.round((marginMinor * 1000) / revenueMinor);
  return tenths / 10;
}
