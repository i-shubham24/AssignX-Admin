import { env } from "@/lib/env";
import type { AuditFilterInput, LedgerFilterInput, RoleActionInput } from "@/demo/db";
import { loadDemoDb, type DemoDb } from "@/demo/load";
import type {
  AnalyticsReport,
  MonthlyCohortRow,
  AuditLogEntry,
  BlacklistEntry,
  BrandKey,
  ConfigKey,
  ConfigValueMap,
  DirectoryUser,
  ExportFormat,
  ExportJobStatus,
  ExportStartResult,
  ExportType,
  OverviewSnapshot,
  PersonDetail,
  PersonPiiReveal,
  PnlGroupBy,
  PnlReport,
  ProjectLedgerDetail,
  ProjectLedgerRow,
  UserRole,
} from "@/types/domain";
import type { Minor } from "@/lib/money";
import {
  adaptAnalytics,
  adaptPnl,
  adaptConfigHistory,
  adaptConfigList,
  adaptLedgerDetail,
  adaptLedgerPage,
  adaptOverview,
  adaptPersonDetail,
} from "./adapters";
import { EXPORT_MIME } from "@/lib/export-file";
import { adminError } from "@/lib/user-error";
import { DELETE, GET, POST, PUT, call, newIdempotencyKey } from "./client";

/** Runs a demo-store function, loading the store on first use. Never reached in REST builds. */
const demo =
  <T>(fn: (db: DemoDb) => T) =>
  async (): Promise<T> =>
    fn(await loadDemoDb());

/* 1. Overview ------------------------------------------------------------ */

export const fetchOverview = () =>
  call<OverviewSnapshot>(GET("/api/v1/admin/overview"), demo((db) => db.getOverview())).then(adaptOverview);

/* 2. Audit Log (Strictly read-only: NO update or delete API exists) ------ */

export const fetchAuditLogs = (filters: AuditFilterInput = {}) => {
  const qs = new URLSearchParams();
  if (filters.actorId && filters.actorId !== "ALL") qs.set("actorId", filters.actorId);
  // AX-007 has no role filter (asked); sending it would 400 under forbidNonWhitelisted.
  if (env.demoMode && filters.role && filters.role !== "ALL") qs.set("role", filters.role);
  if (filters.action && filters.action !== "ALL") qs.set("action", filters.action);
  if (filters.targetType && filters.targetType !== "ALL") qs.set("targetType", filters.targetType);
  if (filters.targetId) qs.set("targetId", filters.targetId);
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  if (filters.cursor) qs.set("cursor", filters.cursor);
  qs.set("limit", String(filters.limit ?? 50));

  // AX-007 returns { items, nextCursor }; `total` is an AdminX ask and may be missing.
  return call<{ items: AuditLogEntry[]; nextCursor: string | null; total?: number }>(
    GET(`/api/v1/admin/audit?${qs.toString()}`),
    demo((db) => db.listAuditLogs(filters)),
  ).then((page) => ({
    // One malformed row is dropped rather than breaking the table.
    items: (Array.isArray(page?.items) ? page.items : []).filter(
      (e): e is AuditLogEntry => Boolean(e && typeof e.id === "string" && typeof e.action === "string" && e.actor && e.target),
    ),
    nextCursor: typeof page?.nextCursor === "string" ? page.nextCursor : null,
    total: typeof page?.total === "number" ? page.total : undefined,
  }));
};

/* 3. Roles --------------------------------------------------------------- */

export const fetchStaff = () =>
  call<DirectoryUser[]>(GET("/api/v1/admin/roles"), demo((db) => db.listStaff()));

export const mutateRole = (input: RoleActionInput, actorId: string) =>
  call<DirectoryUser>(
    POST("/api/v1/admin/roles"),
    demo((db) => db.mutateRole(input, actorId)),
    { body: input, idempotencyKey: newIdempotencyKey("role") },
  );

/* 4. Configuration (AX-006, keys per FND-006) ---------------------------- */

export const fetchConfigs = () =>
  call<unknown>(GET("/api/v1/admin/config"), demo((db) => db.listConfigs())).then(adaptConfigList);

export const fetchConfigHistory = (key: ConfigKey) =>
  call<unknown>(
    GET(`/api/v1/admin/config/${encodeURIComponent(key)}/history`),
    demo((db) => db.getConfigHistory(key)),
  ).then((raw) => adaptConfigHistory(raw, key));

/**
 * AX-006 `PUT /admin/config/:key` takes `{ value, expectedVersion }` and returns `{ key, version }`.
 * The backend's ValidationPipe rejects unknown fields, so the reason is kept out of the body until
 * the DTO accepts it (docs/BACKEND-ASKS.md). The demo store still records it.
 */
export const updateConfigKey = <K extends ConfigKey>(
  key: K,
  input: { value: ConfigValueMap[K]; expectedVersion: number; reason?: string },
  actorId: string,
) =>
  call<{ key: K; version: number }>(
    PUT(`/api/v1/admin/config/${encodeURIComponent(key)}`),
    demo((db) => db.updateConfig(key, input, actorId)),
    { body: { value: input.value, expectedVersion: input.expectedVersion } },
  );

/* 5. Projects Ledger (Read-only) ----------------------------------------- */

export const fetchLedgerProjects = (filters: LedgerFilterInput = {}) => {
  const q = filters.q?.trim();
  const base = {
    ...(filters.status && filters.status !== "ALL" ? { status: filters.status } : {}),
    ...(filters.category && filters.category !== "ALL" ? { category: filters.category } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
    ...(filters.page ? { page: filters.page } : {}),
  };
  type Page = { items: ProjectLedgerRow[]; total: number; page: number; pageSize: number };
  if (q) {
    // Free text can be a client name, so it travels in a POST body, never the URL (proposed change to AX-003).
    return call<Page>(POST("/api/v1/admin/ledger/search"), demo((db) => db.listLedgerProjects(filters)), {
      body: { q, ...base },
    }).then(adaptLedgerPage);
  }
  const qs = new URLSearchParams(Object.entries(base).map(([k, v]) => [k, String(v)]));
  return call<Page>(GET(`/api/v1/admin/ledger?${qs.toString()}`), demo((db) => db.listLedgerProjects(filters))).then(
    adaptLedgerPage,
  );
};

export const fetchLedgerProjectDetail = (projectId: string) =>
  call<ProjectLedgerDetail>(
    GET(`/api/v1/admin/ledger/${encodeURIComponent(projectId)}`),
    demo((db) => db.getLedgerProjectDetail(projectId)),
  ).then(adaptLedgerDetail);

/* 6. Bans & Blacklist ---------------------------------------------------- */

export const executeBanAction = (
  input: { userId: string; action: "suspend" | "remove" | "reinstate"; reason: string },
  actorId: string,
) =>
  call<{ user?: DirectoryUser; payoutQueuedInr?: Minor | null; pendingBalanceInr?: Minor; affectedProjects?: number }>(
    POST("/api/v1/admin/ban"),
    demo((db) => db.banUser(input, actorId)),
    { body: input, idempotencyKey: newIdempotencyKey("ban") },
  );

export const fetchBlacklist = () =>
  call<BlacklistEntry[]>(GET("/api/v1/admin/blacklist"), demo((db) => db.listBlacklist()));

/**
 * Manual blacklist entry. AX-005 body is `{ panHash?, phone?, bankHash?, reason }`. AdminX can't
 * compute the server's keyed hash, so a phone goes as `phone` (ticket shape) and a PAN or bank
 * account goes raw as `pan` / `bankAccount` (proposed change to AX-005; the server hashes and
 * never stores or logs the raw value). In live mode only phone is offered until that ships.
 */
export type BlacklistAddInput = { hashType: "pan" | "phone" | "bank"; rawIdentifier: string; reason: string };

export function blacklistBody(input: BlacklistAddInput): Record<string, string> {
  const raw = input.rawIdentifier.trim();
  if (input.hashType === "phone") return { phone: raw, reason: input.reason };
  if (input.hashType === "pan") return { pan: raw.toUpperCase(), reason: input.reason };
  return { bankAccount: raw, reason: input.reason };
}

export const addBlacklistEntry = (input: BlacklistAddInput, actorId: string) =>
  call<BlacklistEntry>(
    POST("/api/v1/admin/blacklist"),
    demo((db) => db.addBlacklistEntry(input, actorId)),
    { body: blacklistBody(input) },
  );

/** AX-005 `DELETE /admin/blacklist/:id` takes no body; the reason is kept by the demo store only (asked). */
export const removeBlacklistEntry = (id: string, reason: string, actorId: string) =>
  call<void>(
    DELETE(`/api/v1/admin/blacklist/${encodeURIComponent(id)}`),
    demo((db) => db.removeBlacklistEntry(id, reason, actorId)),
  );

/* 7. Profit & Loss ------------------------------------------------------- */

export const fetchPnlReport = (params: { from: string; to: string; groupBy: PnlGroupBy }) => {
  const qs = new URLSearchParams({ from: params.from, to: params.to, groupBy: params.groupBy });
  return call<PnlReport>(GET(`/api/v1/admin/pnl?${qs.toString()}`), demo((db) => db.getPnlReport(params))).then(adaptPnl);
};

export const fetchManualPnlEntries = () =>
  call(GET("/api/v1/admin/pnl/manual-entries"), demo((db) => db.listManualPnlEntries()));

/** AX-002 body: `{ period, salariesInrMinor, otherOpexInrMinor }`. No reason until the DTO accepts one. */
export const updateManualPnl = (
  input: { period: string; salariesInrMinor: Minor; otherOpexInrMinor: Minor; reason?: string },
  actorId: string,
) =>
  call(
    PUT("/api/v1/admin/pnl/manual-entries"),
    demo((db) => db.updateManualPnl(input, actorId)),
    {
      body: { period: input.period, salariesInrMinor: input.salariesInrMinor, otherOpexInrMinor: input.otherOpexInrMinor },
    },
  );

/* 8. Financial Exports (AX-008) ------------------------------------------- */

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      // fall through
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1]?.trim() ?? null;
}

/**
 * Reads an AX-008 export response: `200` with the file, or `202 { exportId }` for a job.
 * Anything else is reported, never treated as a success.
 */
export async function readExportResponse(res: Response, fallbackName: string): Promise<ExportStartResult> {
  const type = res.headers.get("content-type") ?? "";
  if (res.status === 202 || type.includes("application/json")) {
    const data = (await res.json().catch(() => null)) as { exportId?: unknown } | null;
    if (data && typeof data.exportId === "string" && data.exportId) return { kind: "job", exportId: data.exportId };
    throw adminError("The server answered without a file or an export id.", 502);
  }
  const blob = await res.blob();
  return { kind: "file", blob, filename: filenameFromDisposition(res.headers.get("content-disposition")) ?? fallbackName };
}

export const startExportJob = (
  params: { type: ExportType; from: string; to: string; format: ExportFormat },
  actorId: string,
) => {
  const qs = new URLSearchParams({ from: params.from, to: params.to, format: params.format });
  const fallbackName = `assignx-${params.type}-${params.from}-to-${params.to}.${params.format}`;
  return call<ExportStartResult>(
    GET(`/api/v1/admin/exports/${encodeURIComponent(params.type)}?${qs.toString()}`),
    demo((db) => db.startExportJob(params, actorId)),
    {
      headers: { Accept: `${EXPORT_MIME[params.format]}, application/json` },
      parse: (res) => readExportResponse(res, fallbackName),
    },
  );
};

export const pollExportJob = (exportId: string) =>
  call<ExportJobStatus>(
    GET(`/api/v1/admin/exports/jobs/${encodeURIComponent(exportId)}`),
    demo((db) => db.pollExportJob(exportId)),
  );

/* 9. People Directory (No PII in URL query strings) ---------------------- */

export const searchPeople = (params: {
  q?: string;
  role?: UserRole | "ALL";
  status?: "active" | "suspended" | "removed" | "ALL";
  page?: number;
}) => {
  const hasSearch = Boolean(params.q && params.q.trim().length > 0);
  if (hasSearch) {
    // Email / phone searches travel in POST body so PII never enters URLs or server access logs.
    // "ALL" means no filter: it is left out, never sent as a value the DTO would reject.
    const body = {
      q: params.q!.trim(),
      ...(params.role && params.role !== "ALL" ? { role: params.role } : {}),
      ...(params.status && params.status !== "ALL" ? { status: params.status } : {}),
      ...(params.page ? { page: params.page } : {}),
    };
    return call<{ items: DirectoryUser[]; total: number; page: number; pageSize: number }>(
      POST("/api/v1/admin/people/search"),
      demo((db) => db.listPeople(params)),
      { body },
    );
  }
  const qs = new URLSearchParams();
  if (params.role && params.role !== "ALL") qs.set("role", params.role);
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  return call<{ items: DirectoryUser[]; total: number; page: number; pageSize: number }>(
    GET(`/api/v1/admin/people?${qs.toString()}`),
    demo((db) => db.listPeople(params)),
  );
};

export const fetchPersonDetail = (userId: string) =>
  call<PersonDetail>(
    GET(`/api/v1/admin/people/${encodeURIComponent(userId)}`),
    demo((db) => db.getPersonDetail(userId)),
  ).then(adaptPersonDetail);

export const unmaskPersonPii = (userId: string, reason: string, actorId: string) =>
  call<PersonPiiReveal>(
    POST(`/api/v1/admin/people/${encodeURIComponent(userId)}/unmask-pii`),
    demo((db) => db.unmaskPersonPii(userId, reason, actorId)),
    { body: { reason } },
  );

/* 10. Analytics ---------------------------------------------------------- */

/**
 * AX-010: the funnel comes from GET /admin/analytics/funnel?from&to&brand and repeat-client
 * cohorts from GET /admin/analytics/retention?cohort=month (clients only, so AssignX only). If
 * retention is not live yet the page says so instead of showing empty numbers; a funnel failure
 * is a real error.
 */
export const fetchAnalytics = async (params: { brand: BrandKey; from: string; to: string }): Promise<AnalyticsReport> => {
  if (env.demoMode) {
    return call<AnalyticsReport>(GET("/api/v1/admin/analytics/funnel"), demo((db) => db.getAnalyticsReport(params)));
  }
  const qs = new URLSearchParams({ from: params.from, to: params.to, brand: params.brand }).toString();
  const [funnelRes, retentionRes] = await Promise.allSettled([
    call<Partial<AnalyticsReport>>(GET(`/api/v1/admin/analytics/funnel?${qs}`), demo((db) => db.getAnalyticsReport(params))),
    params.brand === "assignx"
      ? call<{ cohorts?: MonthlyCohortRow[] } | MonthlyCohortRow[]>(
          GET("/api/v1/admin/analytics/retention?cohort=month"),
          demo((db) => db.getAnalyticsReport(params).cohorts ?? []),
        )
      : Promise.reject(new Error("No retention feed for doers")),
  ]);
  if (funnelRes.status === "rejected") throw funnelRes.reason;
  return adaptAnalytics(params, funnelRes.value, retentionRes.status === "fulfilled" ? retentionRes.value : null);
};
