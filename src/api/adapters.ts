import {
  ALERT_TITLE,
  PROJECT_STATUS_ORDER,
  QUEUE_META,
  humanizeCode,
  normalizeCategorySlug,
  normalizeProjectStatus,
} from "@/lib/config";
import { isConfigKey } from "@/lib/config-keys";
import type {
  AnalyticsReport,
  BrandKey,
  ConfigEntry,
  ConfigHistoryEntry,
  ConfigKey,
  MonthlyCohortRow,
  OverviewSnapshot,
  PnlBreakdownRow,
  PnlReport,
  PersonDetail,
  ProjectLedgerDetail,
  ProjectLedgerRow,
  ProjectStatus,
  QueueKey,
} from "@/types/domain";

/**
 * Response adapters. The backend and the other surfaces spell statuses and categories
 * differently (DRAFT, UNDER_REVIEW, CONTENT_WRITING, "writing"). Every response that carries
 * them passes through here before a screen sees it. Adapters are idempotent, so demo data
 * passes through unchanged.
 */

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function adaptLedgerRow(row: ProjectLedgerRow): ProjectLedgerRow {
  return {
    ...row,
    status: normalizeProjectStatus(row.status),
    category: normalizeCategorySlug(row.category),
    // AX-003 rows may omit money lines AdminX shows; a missing number reads as zero, never NaN.
    paidInr: num(row.paidInr),
    refundedInr: num(row.refundedInr),
    creditsRedeemedInr: num(row.creditsRedeemedInr),
    gatewayFeeInr: num(row.gatewayFeeInr),
    chargebackInr: num(row.chargebackInr),
    doerCostInr: num(row.doerCostInr),
    supervisorShareInr: num(row.supervisorShareInr),
    marginInr: num(row.marginInr),
  };
}

export function adaptLedgerPage<P extends { items: ProjectLedgerRow[] }>(page: P): P {
  return { ...page, items: (page.items ?? []).map(adaptLedgerRow) };
}

/** AX-003 lists `events, quotes, transactions, payouts, refunds, reserve, invoices, audit`; the rest are AdminX asks. */
export function adaptLedgerDetail(detail: ProjectLedgerDetail): ProjectLedgerDetail {
  return {
    ...detail,
    project: adaptLedgerRow(detail.project),
    events: arr(detail.events),
    quotes: arr(detail.quotes),
    doers: arr<ProjectLedgerDetail["doers"][number]>(detail.doers).map((d) => ({
      ...d,
      discipline: normalizeCategorySlug(d.discipline),
    })),
    transactions: arr(detail.transactions),
    payouts: arr(detail.payouts),
    refunds: arr(detail.refunds),
    reserve: detail.reserve ?? null,
    invoices: arr(detail.invoices),
    flags: arr(detail.flags),
    tickets: arr(detail.tickets),
    ratings: arr(detail.ratings),
    audit: arr(detail.audit),
  };
}

export function adaptOverview(snapshot: OverviewSnapshot): OverviewSnapshot {
  const counts = Object.fromEntries(PROJECT_STATUS_ORDER.map((s) => [s, 0])) as Record<ProjectStatus, number>;
  for (const [raw, value] of Object.entries(snapshot.projectsByStatus ?? {})) {
    const key = normalizeProjectStatus(raw);
    counts[key] = (counts[key] ?? 0) + (Number.isFinite(value) ? value : 0);
  }
  const nowMs = Date.now();
  return {
    ...snapshot,
    projectsByStatus: counts,
    // AX-001 queue rows carry { queue, count, breached, oldestAgeMinutes }; label and target are asks.
    queues: arr<OverviewSnapshot["queues"][number]>(snapshot.queues)
      .filter((q) => q && typeof q.queue === "string")
      .map((q) => ({
        ...q,
        label: q.label ?? QUEUE_META[q.queue as QueueKey]?.label ?? humanizeCode(String(q.queue)),
        count: num(q.count),
        breached: num(q.breached),
        oldestAgeMinutes: num(q.oldestAgeMinutes),
        slaTargetMinutes: num(q.slaTargetMinutes ?? QUEUE_META[q.queue as QueueKey]?.defaultTargetMinutes),
      })),
    // AX-001 breaches carry { projectCode, queue, breachedAt, escalatedTo }; the rest is derived.
    slaBreaches: arr<OverviewSnapshot["slaBreaches"][number]>(snapshot.slaBreaches)
      .filter((b) => b && (typeof b.projectCode === "string" || typeof b.projectId === "string"))
      .map((b, i) => {
        const breachedMs = b.breachedAt ? new Date(b.breachedAt).getTime() : Number.NaN;
        const code = b.projectCode ?? b.projectId;
        return {
          ...b,
          id: b.id ?? `breach-${code}-${b.queue}-${i}`,
          projectCode: code,
          projectId: b.projectId ?? code,
          projectTitle: b.projectTitle ?? "",
          overByMinutes: Number.isFinite(b.overByMinutes)
            ? b.overByMinutes
            : Number.isFinite(breachedMs)
              ? Math.max(0, Math.floor((nowMs - breachedMs) / 60_000))
              : 0,
          escalatedTo: b.escalatedTo ?? "",
        };
      }),
    stalledProjects: arr<ProjectLedgerRow>(snapshot.stalledProjects).map(adaptLedgerRow),
    revenue: {
      todayInrMinor: num(snapshot.revenue?.todayInrMinor),
      monthInrMinor: num(snapshot.revenue?.monthInrMinor),
      capturedCountToday: num(snapshot.revenue?.capturedCountToday),
      capturedCountMonth: num(snapshot.revenue?.capturedCountMonth),
    },
    // AX-001 alerts carry { severity, type, since }; a title is derived when missing.
    alerts: arr<OverviewSnapshot["alerts"][number]>(snapshot.alerts)
      .filter((a) => a && typeof a.type === "string")
      .map((a, i) => ({
        ...a,
        id: a.id ?? `alert-${a.type}-${i}`,
        title: a.title ?? ALERT_TITLE[a.type] ?? humanizeCode(String(a.type)),
        detail: a.detail ?? "",
      })),
    totalProjects: num(snapshot.totalProjects ?? Object.values(counts).reduce((t, n) => t + n, 0)),
    activeProjects: num(snapshot.activeProjects),
  };
}

export function adaptPersonDetail(detail: PersonDetail): PersonDetail {
  return { ...detail, projects: (detail.projects ?? []).map(adaptLedgerRow) };
}

/* Config (AX-006) ----------------------------------------------------------- */

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function displayName(v: unknown): string | null {
  if (typeof v === "string") return v;
  const r = asRecord(v);
  if (r && typeof r.name === "string") return r.name;
  if (r && typeof r.fullName === "string") return r.fullName;
  return null;
}

/**
 * `GET /admin/config` per AX-006: `[{ key, value, version, updatedBy, updatedAt }]`. Also accepts
 * `{ items: [...] }`. Unknown keys and malformed rows are skipped so one bad row never breaks the page.
 */
export function adaptConfigList(raw: unknown): ConfigEntry[] {
  const list = Array.isArray(raw) ? raw : Array.isArray(asRecord(raw)?.items) ? (asRecord(raw)!.items as unknown[]) : [];
  const out: ConfigEntry[] = [];
  for (const item of list) {
    const r = asRecord(item);
    if (!r || !isConfigKey(r.key) || r.value === undefined) continue;
    const version = typeof r.version === "number" && Number.isFinite(r.version) ? r.version : 1;
    out.push({
      key: r.key,
      value: r.value as ConfigEntry["value"],
      version,
      updatedBy: displayName(r.updatedBy ?? r.updatedByName),
      updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : null,
    });
  }
  return out;
}

/** `GET /admin/config/:key/history`. AX-006 gives no shape; reads the fields AdminX proposes and skips bad rows. */
export function adaptConfigHistory(raw: unknown, key: ConfigKey): ConfigHistoryEntry[] {
  const list = Array.isArray(raw) ? raw : Array.isArray(asRecord(raw)?.items) ? (asRecord(raw)!.items as unknown[]) : [];
  const out: ConfigHistoryEntry[] = [];
  list.forEach((item, i) => {
    const r = asRecord(item);
    if (!r || typeof r.version !== "number") return;
    out.push({
      id: typeof r.id === "string" ? r.id : `${key}-v${r.version}-${i}`,
      key,
      version: r.version,
      beforeValue: r.beforeValue ?? r.before ?? null,
      afterValue: r.afterValue ?? r.after ?? r.value ?? null,
      updatedBy: displayName(r.updatedBy ?? r.updatedByName),
      updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : "",
      reason: typeof r.reason === "string" ? r.reason : null,
    });
  });
  return out;
}

/**
 * AX-010 analytics. The funnel response may omit `bySource` and `externalDashboards`; retention
 * may come back as `{ cohorts }` or a bare array, or be missing (null) when that route isn't live.
 */
export function adaptAnalytics(
  params: { brand: BrandKey; from: string; to: string },
  funnel: Partial<AnalyticsReport> | null | undefined,
  retention: { cohorts?: MonthlyCohortRow[] } | MonthlyCohortRow[] | null,
): AnalyticsReport {
  const f = funnel ?? {};
  const cohorts =
    retention === null ? null : Array.isArray(retention) ? retention : arr<MonthlyCohortRow>(retention.cohorts);
  return {
    brand: params.brand,
    from: params.from,
    to: params.to,
    funnel: arr<Partial<AnalyticsReport["funnel"][number]>>(f.funnel).map((s) => ({
      step: String(s.step ?? ""),
      count: num(s.count),
      dropOffPct: num(s.dropOffPct),
      medianHoursToNext: typeof s.medianHoursToNext === "number" ? s.medianHoursToNext : null,
    })),
    cohorts,
    // AX-010 says "by acquisition source"; the field name isn't fixed yet, so both spellings are read.
    bySource: arr<AnalyticsReport["bySource"][number]>(
      f.bySource ?? (f as { byAcquisitionSource?: unknown }).byAcquisitionSource,
    ),
    externalDashboards: arr<AnalyticsReport["externalDashboards"][number]>(f.externalDashboards),
  };
}

/**
 * AX-002 P&L. The ticket's totals have no `supervisorShare` and its rows no `label`, trend or
 * category series (asked). Missing lines read as 0 and the page still renders.
 */
export function adaptPnl(raw: PnlReport): PnlReport {
  const r = (raw ?? {}) as Partial<PnlReport>;
  const t = (r.totals ?? {}) as Partial<PnlReport["totals"]>;
  const row = (b: Partial<PnlBreakdownRow>): PnlBreakdownRow => ({
    ...b,
    key: String(b.key ?? ""),
    label: b.label ?? String(b.key ?? ""),
    projects: num(b.projects),
    grossRevenue: num(b.grossRevenue),
    doerCost: num(b.doerCost),
    supervisorShare: num(b.supervisorShare),
    grossMargin: num(b.grossMargin),
    marginPct: num(b.marginPct),
  });
  return {
    period: {
      from: r.period?.from ?? "",
      to: r.period?.to ?? "",
      key: r.period?.key ?? "",
      label: r.period?.label ?? "",
    },
    currenciesPresent: arr<PnlReport["currenciesPresent"][number]>(r.currenciesPresent).length
      ? arr<PnlReport["currenciesPresent"][number]>(r.currenciesPresent)
      : ["INR"],
    totals: {
      grossRevenue: num(t.grossRevenue),
      refunds: num(t.refunds),
      netRevenue: num(t.netRevenue),
      doerCost: num(t.doerCost),
      supervisorShare: num(t.supervisorShare),
      paymentProcessing: num(t.paymentProcessing),
      chargebacks: num(t.chargebacks),
      creditsRedeemed: num(t.creditsRedeemed),
      grossMargin: num(t.grossMargin),
      salaries: num(t.salaries),
      otherOpex: num(t.otherOpex),
      netMargin: num(t.netMargin),
    },
    breakdown: arr<Partial<PnlBreakdownRow>>(r.breakdown).map(row),
    monthlyTrend: arr<PnlReport["monthlyTrend"][number]>(r.monthlyTrend),
    categoryMarginSeries: arr<Partial<PnlBreakdownRow>>(r.categoryMarginSeries).map(row),
  };
}
