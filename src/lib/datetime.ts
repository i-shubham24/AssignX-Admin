/**
 * Dates are stored as UTC ISO strings and displayed in IST (Asia/Kolkata).
 * Indian financial year runs April 1 to March 31.
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const IST_TIMEZONE = "Asia/Kolkata";

const istDateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: IST_TIMEZONE,
});

const istDateOnly = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: IST_TIMEZONE,
});

const istShortDateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: IST_TIMEZONE,
});

const istParts = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: IST_TIMEZONE,
});

export function toDate(value: string | number | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatIstDateTime(value: string | number | Date): string {
  return istDateTime.format(toDate(value));
}

export function formatIstShort(value: string | number | Date): string {
  return istShortDateTime.format(toDate(value));
}

export function formatIstDate(value: string | number | Date): string {
  return istDateOnly.format(toDate(value));
}

export function formatIstDayHeading(value: string | number | Date = new Date()): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: IST_TIMEZONE,
  }).format(toDate(value));
}

export function toIstIsoDate(value: string | number | Date): string {
  return istParts.format(toDate(value));
}

export function formatSpan(ms: number): string {
  const abs = Math.abs(ms);
  if (abs < MINUTE) return "<1m";
  if (abs < HOUR) return `${Math.floor(abs / MINUTE)}m`;
  if (abs < DAY) {
    const h = Math.floor(abs / HOUR);
    const m = Math.floor((abs % HOUR) / MINUTE);
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(abs / DAY);
  const h = Math.floor((abs % DAY) / HOUR);
  return h ? `${d}d ${h}h` : `${d}d`;
}

export function formatRelative(value: string | number | Date, now = Date.now()): string {
  const diff = toDate(value).getTime() - now;
  const abs = Math.abs(diff);
  if (abs < MINUTE) return "just now";
  if (abs < 7 * DAY) return diff < 0 ? `${formatSpan(diff)} ago` : `in ${formatSpan(diff)}`;
  return formatIstDate(value);
}

/** Returns Indian Financial Year label for a given UTC date in IST, e.g. "2026-27". */
export function getFinancialYear(value: string | number | Date): string {
  const iso = toIstIsoDate(value);
  const [yStr, mStr] = iso.split("-");
  const y = Number.parseInt(yStr ?? "2026", 10);
  const m = Number.parseInt(mStr ?? "4", 10);
  const startYear = m >= 4 ? y : y - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endShort}`;
}

export function getFyQuarter(value: string | number | Date): { fy: string; quarter: 1 | 2 | 3 | 4; label: string } {
  const iso = toIstIsoDate(value);
  const m = Number.parseInt(iso.split("-")[1] ?? "4", 10);
  const fy = getFinancialYear(value);
  const quarter: 1 | 2 | 3 | 4 = m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 && m <= 12 ? 3 : 4;
  return { fy, quarter, label: `Q${quarter} FY ${fy}` };
}

export function getMonthKey(value: string | number | Date): string {
  return toIstIsoDate(value).slice(0, 7);
}

/** Start of a YYYY-MM-DD calendar day in IST, as epoch ms. Date filters are IST days, not UTC days. */
export function istDayStartMs(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00.000+05:30`).getTime();
}

/** End of a YYYY-MM-DD calendar day in IST, as epoch ms. */
export function istDayEndMs(isoDate: string): number {
  return new Date(`${isoDate}T23:59:59.999+05:30`).getTime();
}

/**
 * Calendar dates of an Indian financial-year quarter. `fyStartYear` 2026 means FY 2026-27,
 * so Q1 is Apr-Jun 2026 and Q4 is Jan-Mar 2027.
 */
export function fyQuarterRange(fyStartYear: number, quarter: 1 | 2 | 3 | 4): { from: string; to: string } {
  const startMonth = [4, 7, 10, 1][quarter - 1]!;
  const year = quarter === 4 ? fyStartYear + 1 : fyStartYear;
  const endMonth = startMonth + 2;
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  const mm = (n: number) => String(n).padStart(2, "0");
  return { from: `${year}-${mm(startMonth)}-01`, to: `${year}-${mm(endMonth)}-${mm(lastDay)}` };
}
