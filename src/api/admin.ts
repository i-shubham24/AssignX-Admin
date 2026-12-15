import * as db from "@/demo/db";
import type {
  AnalyticsReport,
  AuditLogEntry,
  BlacklistEntry,
  BrandKey,
  ConfigEntry,
  ConfigHistoryEntry,
  ConfigKey,
  ConfigValueMap,
  DirectoryUser,
  ExportFormat,
  ExportJob,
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
import { DELETE, GET, POST, PUT, call, newIdempotencyKey } from "./client";

/* 1. Overview ------------------------------------------------------------ */

export const fetchOverview = () =>
  call<OverviewSnapshot>(GET("/api/v1/admin/overview"), () => db.getOverview());

/* 2. Audit Log (Strictly read-only: NO update or delete API exists) ------ */

export const fetchAuditLogs = (filters: db.AuditFilterInput = {}) => {
  const qs = new URLSearchParams();
  if (filters.actorId && filters.actorId !== "ALL") qs.set("actorId", filters.actorId);
  if (filters.role && filters.role !== "ALL") qs.set("role", filters.role);
  if (filters.action && filters.action !== "ALL") qs.set("action", filters.action);
  if (filters.targetType && filters.targetType !== "ALL") qs.set("targetType", filters.targetType);
  if (filters.targetId) qs.set("targetId", filters.targetId);
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  if (filters.cursor) qs.set("cursor", filters.cursor);
  qs.set("limit", String(filters.limit ?? 50));

  return call<{ items: AuditLogEntry[]; nextCursor: string | null; total: number }>(
    GET(`/api/v1/admin/audit?${qs.toString()}`),
    () => db.listAuditLogs(filters),
  );
};

/* 3. Roles --------------------------------------------------------------- */

export const fetchStaff = () =>
  call<DirectoryUser[]>(GET("/api/v1/admin/roles"), () => db.listStaff());

export const mutateRole = (input: db.RoleActionInput, actorId: string) =>
  call<DirectoryUser>(
    POST("/api/v1/admin/roles"),
    () => db.mutateRole(input, actorId),
    { body: input, idempotencyKey: newIdempotencyKey("role") },
  );

/* 4. Configuration ------------------------------------------------------- */

export const fetchConfigs = () =>
  call<ConfigEntry[]>(GET("/api/v1/admin/config"), () => db.listConfigs());

export const fetchConfigHistory = (key: ConfigKey) =>
  call<ConfigHistoryEntry[]>(GET(`/api/v1/admin/config/${encodeURIComponent(key)}/history`), () =>
    db.getConfigHistory(key),
  );

export const updateConfigKey = <K extends ConfigKey>(
  key: K,
  input: { value: ConfigValueMap[K]; expectedVersion: number; reason: string },
  actorId: string,
) =>
  call<ConfigEntry<K>>(
    PUT(`/api/v1/admin/config/${encodeURIComponent(key)}`),
    () => db.updateConfig(key, input, actorId),
    { body: input },
  );

/* 5. Projects Ledger (Read-only) ----------------------------------------- */

export const fetchLedgerProjects = (filters: db.LedgerFilterInput = {}) => {
  const qs = new URLSearchParams();
  if (filters.q) qs.set("q", filters.q);
  if (filters.status && filters.status !== "ALL") qs.set("status", filters.status);
  if (filters.category && filters.category !== "ALL") qs.set("category", filters.category);
  if (filters.from) qs.set("from", filters.from);
  if (filters.to) qs.set("to", filters.to);
  if (filters.page) qs.set("page", String(filters.page));

  return call<{ items: ProjectLedgerRow[]; total: number; page: number; pageSize: number }>(
    GET(`/api/v1/admin/ledger?${qs.toString()}`),
    () => db.listLedgerProjects(filters),
  );
};

export const fetchLedgerProjectDetail = (projectId: string) =>
  call<ProjectLedgerDetail>(GET(`/api/v1/admin/ledger/${encodeURIComponent(projectId)}`), () =>
    db.getLedgerProjectDetail(projectId),
  );

/* 6. Bans & Blacklist ---------------------------------------------------- */

export const executeBanAction = (
  input: { userId: string; action: "suspend" | "remove" | "reinstate"; reason: string },
  actorId: string,
) =>
  call<{ user: DirectoryUser; payoutQueuedInr: Minor | null; affectedProjects: number }>(
    POST("/api/v1/admin/ban"),
    () => db.banUser(input, actorId),
    { body: input, idempotencyKey: newIdempotencyKey("ban") },
  );

export const fetchBlacklist = () =>
  call<BlacklistEntry[]>(GET("/api/v1/admin/blacklist"), () => db.listBlacklist());

export const addBlacklistEntry = (
  input: { hashType: "pan" | "phone" | "bank"; rawIdentifier: string; reason: string },
  actorId: string,
) =>
  call<BlacklistEntry>(
    POST("/api/v1/admin/blacklist"),
    () => db.addBlacklistEntry(input, actorId),
    { body: input },
  );

export const removeBlacklistEntry = (id: string, reason: string, actorId: string) =>
  call<void>(
    DELETE(`/api/v1/admin/blacklist/${encodeURIComponent(id)}`),
    () => db.removeBlacklistEntry(id, reason, actorId),
    { body: { reason } },
  );

/* 7. Profit & Loss ------------------------------------------------------- */

export const fetchPnlReport = (params: { from: string; to: string; groupBy: PnlGroupBy }) => {
  const qs = new URLSearchParams({ from: params.from, to: params.to, groupBy: params.groupBy });
  return call<PnlReport>(GET(`/api/v1/admin/pnl?${qs.toString()}`), () => db.getPnlReport(params));
};

export const fetchManualPnlEntries = () =>
  call(GET("/api/v1/admin/pnl/manual-entries"), () => db.listManualPnlEntries());

export const updateManualPnl = (
  input: { period: string; salariesInrMinor: Minor; otherOpexInrMinor: Minor; reason: string },
  actorId: string,
) =>
  call(
    PUT("/api/v1/admin/pnl/manual-entries"),
    () => db.updateManualPnl(input, actorId),
    { body: input },
  );

/* 8. Financial Exports --------------------------------------------------- */

export const startExportJob = (
  params: { type: ExportType; from: string; to: string; format: ExportFormat },
  actorId: string,
) => {
  const qs = new URLSearchParams({ from: params.from, to: params.to, format: params.format });
  return call<ExportJob>(
    GET(`/api/v1/admin/exports/${encodeURIComponent(params.type)}?${qs.toString()}`),
    () => db.startExportJob(params, actorId),
  );
};

export const pollExportJob = (exportId: string) =>
  call<ExportJob>(GET(`/api/v1/admin/exports/jobs/${encodeURIComponent(exportId)}`), () =>
    db.pollExportJob(exportId),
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
    return call<{ items: DirectoryUser[]; total: number; page: number; pageSize: number }>(
      POST("/api/v1/admin/people/search"),
      () => db.listPeople(params),
      { body: params },
    );
  }
  const qs = new URLSearchParams();
  if (params.role && params.role !== "ALL") qs.set("role", params.role);
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  return call<{ items: DirectoryUser[]; total: number; page: number; pageSize: number }>(
    GET(`/api/v1/admin/people?${qs.toString()}`),
    () => db.listPeople(params),
  );
};

export const fetchPersonDetail = (userId: string) =>
  call<PersonDetail>(GET(`/api/v1/admin/people/${encodeURIComponent(userId)}`), () =>
    db.getPersonDetail(userId),
  );

export const unmaskPersonPii = (userId: string, reason: string, actorId: string) =>
  call<PersonPiiReveal>(
    POST(`/api/v1/admin/people/${encodeURIComponent(userId)}/unmask-pii`),
    () => db.unmaskPersonPii(userId, reason, actorId),
    { body: { reason } },
  );

/* 10. Analytics ---------------------------------------------------------- */

export const fetchAnalytics = (params: { brand: BrandKey; from: string; to: string }) => {
  const qs = new URLSearchParams({ from: params.from, to: params.to, brand: params.brand });
  return call<AnalyticsReport>(GET(`/api/v1/admin/analytics/funnel?${qs.toString()}`), () =>
    db.getAnalyticsReport(params),
  );
};
