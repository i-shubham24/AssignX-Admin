import {
  DEADLINE_QUEUES,
  QUEUE_META,
  normalizeCategorySlug,
} from "@/lib/config";
import {
  DAY,
  MINUTE,
  getFinancialYear,
  getFyQuarter,
  getMonthKey,
  istDayEndMs,
  istDayStartMs,
  toIstIsoDate,
} from "@/lib/datetime";
import { buildExportBlob, type ExportTable } from "@/lib/export-file";
import { computeCumulativeTds } from "@/lib/margin";
import { marginPctValue, type Currency, type Minor } from "@/lib/money";
import { CONFIG_META, isConfigKey, validateConfigValue } from "@/lib/config-keys";
import { adminError } from "@/lib/user-error";
import type {
  AcquisitionSourceRow,
  FunnelStep,
  MonthlyCohortRow,
  AdminConsoleRole,
  AdminOperator,
  AnalyticsReport,
  AuditAction,
  AuditLogEntry,
  AuditTargetType,
  BlacklistEntry,
  BrandKey,
  ConfigEntry,
  ConfigHistoryEntry,
  ConfigKey,
  ConfigValueMap,
  DirectoryUser,
  ExportFormat,
  ExportJobStatus,
  ExportStartResult,
  ExportType,
  LiveAlertItem,
  OverviewSnapshot,
  PersonDetail,
  PersonPiiReveal,
  PnlBreakdownRow,
  PnlGroupBy,
  PnlMonthlyTrendPoint,
  PnlReport,
  ProjectLedgerDetail,
  ProjectLedgerRow,
  ProjectStatus,
  QueueHealthRow,
  QueueKey,
  SlaBreachItem,
  StaffRole,
  UserRole,
} from "@/types/domain";
import { createInitialSeed, simpleHash, type DemoDatabaseSnapshot } from "./seed";

let dbState: DemoDatabaseSnapshot = createInitialSeed();
let idCounter = 9000;
const nextId = (prefix: string) => `${prefix}-${++idCounter}`;

export function resetDemoDb(nowMs?: number): void {
  dbState = createInitialSeed(nowMs);
  exportJobs.clear();
  idCounter = 9000;
}

function getOperatorOrThrow(actorId: string): DirectoryUser {
  const actor = dbState.users.find((u) => u.id === actorId);
  if (!actor || actor.status !== "active") {
    throw adminError("Your session is not active.", 401);
  }
  return actor;
}

function requireAdminConsoleRole(actorId: string): DirectoryUser {
  const actor = getOperatorOrThrow(actorId);
  if (actor.role !== "FOUNDER" && actor.role !== "ADMIN") {
    throw adminError("You do not have permission to perform this action.", 403);
  }
  return actor;
}

function appendAudit(params: {
  actor: { id: string; name: string; role: UserRole };
  action: AuditAction;
  target: { type: AuditTargetType; id: string; label?: string };
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason?: string | null;
}): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: nextId("aud"),
    at: new Date().toISOString(),
    actor: params.actor,
    action: params.action,
    target: params.target,
    before: params.before,
    after: params.after,
    reason: params.reason ?? null,
    ip: "103.21.44.18",
  };
  dbState.auditLogs.unshift(entry);
  return entry;
}

/* Auth helpers (demo) ---------------------------------------------------- */

export function getDemoOperators(): AdminOperator[] {
  return dbState.users
    .filter((u): u is DirectoryUser & { role: AdminConsoleRole } => u.role === "FOUNDER" || u.role === "ADMIN")
    .map((u) => ({
      id: u.id,
      email: u.email,
      phoneE164: u.phoneE164,
      fullName: u.fullName,
      role: u.role,
      status: u.status,
      twoFactorEnabled: u.staffProfile?.twoFactorEnabled ?? true,
      joinedAt: u.createdAt,
      lastActiveAt: u.lastActiveAt,
    }));
}

export function findDemoOperatorByRole(role: AdminConsoleRole): AdminOperator {
  const found = getDemoOperators().find((o) => o.role === role && o.status === "active");
  if (!found) throw adminError("No active operator for role.", 404);
  return found;
}

export function findDemoOperatorByEmail(email: string): AdminOperator | null {
  const lower = email.trim().toLowerCase();
  return getDemoOperators().find((o) => o.email.toLowerCase() === lower && o.status === "active") ?? null;
}

/* 1. Overview ------------------------------------------------------------ */

export function getOverview(nowMs = Date.now()): OverviewSnapshot {
  const projectsByStatus: Record<ProjectStatus, number> = {
    awaiting_quote: 0,
    awaiting_payment: 0,
    in_progress: 0,
    in_review: 0,
    delivered: 0,
    completed: 0,
    cancelled: 0,
  };

  for (const p of dbState.projects) {
    projectsByStatus[p.status] += 1;
  }

  const slaCfg = configValue("sla");
  const targetByQueue = new Map<QueueKey, { target: number; escalateTo: string }>();
  for (const row of slaCfg) {
    targetByQueue.set(row.queue, { target: row.targetMinutes, escalateTo: row.escalateTo });
  }

  const queueKeys: QueueKey[] = [
    "quote",
    "assignment",
    "sourcing",
    "active",
    "qc",
    "disbursement",
    "held_messages",
    "support",
  ];

  const slaBreaches: SlaBreachItem[] = [];
  const queues: QueueHealthRow[] = queueKeys.map((q) => {
    const meta = QUEUE_META[q];
    const cfg = targetByQueue.get(q);
    const targetMinutes = cfg?.target ?? meta.defaultTargetMinutes;
    const escalateTo = cfg?.escalateTo ?? meta.defaultEscalateTo;

    if (q === "held_messages") {
      const oldest = dbState.heldMessagesOldestAgeMinutes;
      const breached = oldest > targetMinutes ? Math.min(dbState.heldMessagesCount, 2) : 0;
      return {
        queue: q,
        label: meta.label,
        count: dbState.heldMessagesCount,
        breached,
        oldestAgeMinutes: oldest,
        slaTargetMinutes: targetMinutes,
      };
    }

    if (q === "support") {
      return {
        queue: q,
        label: meta.label,
        count: dbState.supportQueueCount,
        breached: dbState.supportBreachedCount,
        oldestAgeMinutes: dbState.supportOldestAgeMinutes,
        slaTargetMinutes: targetMinutes,
      };
    }

    const items = dbState.projects.filter((p) => p.currentQueue === q);
    let breached = 0;
    let oldestAgeMinutes = 0;

    for (const p of items) {
      if (!p.queueEnteredAt) continue;
      const ageMinutes = Math.max(0, Math.floor((nowMs - new Date(p.queueEnteredAt).getTime()) / MINUTE));
      if (ageMinutes > oldestAgeMinutes) oldestAgeMinutes = ageMinutes;
      if (DEADLINE_QUEUES.has(q)) {
        // PRD 5.2 / OPS-001: active work breaches when the project deadline passes.
        const deadlineMs = p.deadlineUtc ? new Date(p.deadlineUtc).getTime() : Number.NaN;
        if (Number.isFinite(deadlineMs) && nowMs > deadlineMs) {
          breached += 1;
          slaBreaches.push({
            id: `br-${p.id}-${q}`,
            projectId: p.id,
            projectCode: p.code,
            projectTitle: p.title,
            queue: q,
            overByMinutes: Math.floor((nowMs - deadlineMs) / MINUTE),
            breachedAt: new Date(deadlineMs).toISOString(),
            escalatedTo: escalateTo,
          });
        }
        continue;
      }
      if (ageMinutes > targetMinutes) {
        breached += 1;
        const breachedAtMs = new Date(p.queueEnteredAt).getTime() + targetMinutes * MINUTE;
        slaBreaches.push({
          id: `br-${p.id}-${q}`,
          projectId: p.id,
          projectCode: p.code,
          projectTitle: p.title,
          queue: q,
          overByMinutes: ageMinutes - targetMinutes,
          breachedAt: new Date(breachedAtMs).toISOString(),
          escalatedTo: escalateTo,
        });
      }
    }

    return {
      queue: q,
      label: meta.label,
      count: items.length,
      breached,
      oldestAgeMinutes,
      slaTargetMinutes: targetMinutes,
    };
  });

  slaBreaches.sort((a, b) => b.overByMinutes - a.overByMinutes);

  const stalledProjects = dbState.projects.filter(
    (p) =>
      p.stalled ||
      ((p.status === "awaiting_quote" || p.status === "in_progress" || p.status === "in_review") && p.currentQueue === null),
  );

  // "Today" is the IST calendar day (brief: dates in IST).
  const todayIso = toIstIsoDate(nowMs);
  const currentMonth = getMonthKey(nowMs);
  let todayInrMinor = 0;
  let monthInrMinor = 0;
  let capturedCountToday = 0;
  let capturedCountMonth = 0;

  for (const p of dbState.projects) {
    if (!p.paidAt || p.paidInr <= 0) continue;
    if (toIstIsoDate(p.paidAt) === todayIso) {
      todayInrMinor += p.paidInr;
      capturedCountToday += 1;
    }
    if (getMonthKey(p.paidAt) === currentMonth) {
      monthInrMinor += p.paidInr;
      capturedCountMonth += 1;
    }
  }

  const alerts: LiveAlertItem[] = [
    ...stalledProjects.map((sp) => ({
      id: `stalled-${sp.id}`,
      severity: "critical" as const,
      type: "stalled_no_queue" as const,
      title: `Stalled project in no queue: ${sp.code}`,
      detail: `${sp.title} is in status ${sp.status.replace(/_/g, " ")} with no owning queue.`,
      since: sp.updatedAt,
      projectId: sp.id,
      projectCode: sp.code,
    })),
    ...dbState.liveAlerts,
  ];

  const activeProjects =
    projectsByStatus.awaiting_quote +
    projectsByStatus.awaiting_payment +
    projectsByStatus.in_progress +
    projectsByStatus.in_review +
    projectsByStatus.delivered;

  return {
    projectsByStatus,
    queues,
    slaBreaches,
    stalledProjects,
    revenue: {
      todayInrMinor,
      monthInrMinor,
      capturedCountToday,
      capturedCountMonth,
    },
    alerts,
    totalProjects: dbState.projects.length,
    activeProjects,
  };
}

/* 2. Audit Log (Append-only, read-only) ---------------------------------- */

export interface AuditFilterInput {
  actorId?: string;
  role?: UserRole | "ALL";
  action?: AuditAction | "ALL";
  targetType?: AuditTargetType | "ALL";
  targetId?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}

export function listAuditLogs(filters: AuditFilterInput = {}): {
  items: AuditLogEntry[];
  nextCursor: string | null;
  total: number;
} {
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
  const fromMs = filters.from ? istDayStartMs(filters.from) : null;
  const toMs = filters.to ? istDayEndMs(filters.to) : null;
  const targetNeedle = filters.targetId?.trim().toLowerCase() ?? "";

  const filtered = dbState.auditLogs.filter((entry) => {
    if (filters.actorId && filters.actorId !== "ALL" && entry.actor.id !== filters.actorId) return false;
    if (filters.role && filters.role !== "ALL" && entry.actor.role !== filters.role) return false;
    if (filters.action && filters.action !== "ALL" && entry.action !== filters.action) return false;
    if (filters.targetType && filters.targetType !== "ALL" && entry.target.type !== filters.targetType) return false;
    if (targetNeedle) {
      const idMatch = entry.target.id.toLowerCase().includes(targetNeedle);
      const labelMatch = (entry.target.label ?? "").toLowerCase().includes(targetNeedle);
      if (!idMatch && !labelMatch) return false;
    }
    const atMs = new Date(entry.at).getTime();
    if (fromMs !== null && atMs < fromMs) return false;
    if (toMs !== null && atMs > toMs) return false;
    return true;
  });

  const offset = filters.cursor ? Number.parseInt(filters.cursor, 10) || 0 : 0;
  const items = filtered.slice(offset, offset + limit);
  const nextCursor = offset + limit < filtered.length ? String(offset + limit) : null;
  return { items, nextCursor, total: filtered.length };
}

/* 3. Roles (Founder-only QQD and Admin) ---------------------------------- */

export function listStaff(): DirectoryUser[] {
  const order: Record<StaffRole, number> = { FOUNDER: 0, ADMIN: 1, QQD: 2, SUPERVISOR: 3, SUPPORT: 4 };
  return dbState.users
    .filter((u): u is DirectoryUser & { role: StaffRole } =>
      u.role === "FOUNDER" || u.role === "ADMIN" || u.role === "QQD" || u.role === "SUPERVISOR" || u.role === "SUPPORT",
    )
    .sort((a, b) => order[a.role] - order[b.role]);
}

/**
 * Every path that changes a staff role or status runs this check: the change may never leave
 * the platform without an active founder.
 */
function assertKeepsAFounder(target: DirectoryUser, nextRole: UserRole, nextStatus: DirectoryUser["status"]): void {
  if (target.role !== "FOUNDER" || target.status !== "active") return;
  if (nextRole === "FOUNDER" && nextStatus === "active") return;
  const activeFounders = dbState.users.filter((u) => u.role === "FOUNDER" && u.status === "active");
  if (activeFounders.length <= 1) {
    throw adminError("You can't remove the last active founder.", 422, "LAST_FOUNDER");
  }
}

export interface RoleActionInput {
  action: "appoint" | "revoke";
  email: string;
  fullName?: string;
  phoneE164?: string;
  role: StaffRole;
  reason: string;
}

export function mutateRole(input: RoleActionInput, actorId: string): DirectoryUser {
  const actor = requireAdminConsoleRole(actorId);
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw adminError("Provide a clear reason of at least 5 characters.", 400);
  }

  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw adminError("Enter a valid work email address.", 400);
  }

  // Only FOUNDER may appoint or revoke QQD, ADMIN, or FOUNDER
  if ((input.role === "QQD" || input.role === "ADMIN" || input.role === "FOUNDER") && actor.role !== "FOUNDER") {
    throw adminError("Only the founder can appoint or revoke QQD and Admin roles.", 403);
  }

  if (input.action === "appoint") {
    if (input.role === "FOUNDER") {
      throw adminError("Additional founders cannot be appointed from this form.", 403);
    }
    const fullName = (input.fullName ?? "").trim();
    const phone = (input.phoneE164 ?? "").trim();
    if (fullName.length < 2 || fullName.length > 80) {
      throw adminError("Full name must be between 2 and 80 characters.", 400);
    }
    if (!/^\+[1-9]\d{6,14}$/.test(phone)) {
      throw adminError("Phone number must be in E.164 format (for example +919810000099).", 400);
    }

    const emailClash = dbState.users.find((u) => u.email.toLowerCase() === email);
    const phoneClash = dbState.users.find((u) => u.phoneE164 === phone);
    const clash = emailClash ?? phoneClash;

    for (const c of [emailClash, phoneClash]) {
      if (c && (c.role === "CLIENT" || c.role === "DOER")) {
        throw adminError(
          `This email or phone already belongs to a ${c.role.toLowerCase()}. Clients and doers can't be made staff. Use a new work email and phone.`,
          409,
          "CROSS_SURFACE",
        );
      }
    }
    if (emailClash && phoneClash && emailClash.id !== phoneClash.id) {
      throw adminError("This email and this phone belong to two different people. Check both and try again.", 409);
    }

    if (clash) {
      if ((clash.role === "ADMIN" || clash.role === "QQD" || clash.role === "FOUNDER") && actor.role !== "FOUNDER") {
        throw adminError("Only the founder can modify QQD or Admin accounts.", 403);
      }
      // Appointing an existing staff email changes that person's role. The same last-founder
      // rule as revoke applies, and a founder is never demoted from this form.
      assertKeepsAFounder(clash, input.role, "active");
      if (clash.role === "FOUNDER") {
        throw adminError(
          "This email belongs to a founder. A founder's role can't be changed from the appoint form.",
          422,
          "FOUNDER_ROLE_CHANGE",
        );
      }
      const before = { role: clash.role, status: clash.status };
      clash.role = input.role;
      clash.status = "active";
      clash.fullName = fullName;
      clash.phoneE164 = phone;
      if (clash.staffProfile) clash.staffProfile.revokedReason = null;

      appendAudit({
        actor: { id: actor.id, name: actor.fullName, role: actor.role },
        action: "ROLE_APPOINTED",
        target: { type: "user", id: clash.id, label: `${clash.fullName} (${input.role})` },
        before,
        after: { role: input.role, status: "active" },
        reason,
      });
      return clash;
    }

    const created: DirectoryUser = {
      id: nextId("u-staff"),
      role: input.role,
      email,
      phoneE164: phone,
      fullName,
      dateOfBirth: null,
      status: "active",
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      projectsCount: 0,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 0,
      staffProfile: {
        categories: [],
        activeProjectsCount: 0,
        averageRating: null,
        twoFactorEnabled: false,
      },
    };
    dbState.users.unshift(created);
    appendAudit({
      actor: { id: actor.id, name: actor.fullName, role: actor.role },
      action: "ROLE_APPOINTED",
      target: { type: "user", id: created.id, label: `${created.fullName} (${input.role})` },
      before: null,
      after: { role: input.role, email, status: "active" },
      reason,
    });
    return created;
  }

  // Revoke flow
  const target = dbState.users.find((u) => u.email.toLowerCase() === email);
  if (!target || target.role === "CLIENT" || target.role === "DOER") {
    throw adminError("Staff member not found.", 404);
  }
  if ((target.role === "QQD" || target.role === "ADMIN" || target.role === "FOUNDER") && actor.role !== "FOUNDER") {
    throw adminError("Only the founder can revoke QQD, Admin, or Founder roles.", 403);
  }
  assertKeepsAFounder(target, target.role, "suspended");
  if (target.role === "SUPERVISOR" && (target.staffProfile?.activeProjectsCount ?? 0) > 0) {
    throw adminError(
      `This supervisor still has ${target.staffProfile?.activeProjectsCount} active projects. Reassign them before revoking.`,
      422,
      "HAS_ACTIVE_PROJECTS",
    );
  }

  const before = { role: target.role, status: target.status };
  target.status = "suspended";
  if (target.staffProfile) target.staffProfile.revokedReason = reason;

  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: "ROLE_REVOKED",
    target: { type: "user", id: target.id, label: `${target.fullName} (${target.role})` },
    before,
    after: { role: target.role, status: "suspended", sessionsRevoked: true },
    reason,
  });
  return target;
}

/* 4. Configuration ------------------------------------------------------- */

export function listConfigs(): ConfigEntry[] {
  return Object.values(dbState.configs);
}

export function getConfigHistory(key: ConfigKey): ConfigHistoryEntry[] {
  return dbState.configHistory.filter((h) => h.key === key);
}

export function updateConfig<K extends ConfigKey>(
  key: K,
  input: { value: ConfigValueMap[K]; expectedVersion: number; reason?: string },
  actorId: string,
): { key: K; version: number } {
  const actor = requireAdminConsoleRole(actorId);
  if (!isConfigKey(key)) throw adminError("Configuration key not found.", 404);
  if (CONFIG_META[key].founderOnly && actor.role !== "FOUNDER") {
    throw adminError(`Only the founder can change ${CONFIG_META[key].label.toLowerCase()}.`, 403);
  }
  const current = dbState.configs[key] as ConfigEntry<K> | undefined;
  if (!current) throw adminError("Configuration key not found.", 404);
  if (input.expectedVersion !== current.version) {
    throw adminError("Someone changed this. Reload to see their version.", 409, "VERSION_CONFLICT");
  }
  // AX-006 PUT body is { value, expectedVersion }. A reason is optional until the backend accepts one.
  const reason = (input.reason ?? "").trim() || null;
  const invalid = validateConfigValue(key, input.value);
  if (invalid) throw adminError(invalid, 400);

  const beforeValue = structuredClone(current.value);
  const nextVersion = current.version + 1;
  const nowIso = new Date().toISOString();

  current.value = structuredClone(input.value);
  current.version = nextVersion;
  current.updatedBy = actor.fullName;
  current.updatedAt = nowIso;

  dbState.configHistory.unshift({
    id: nextId("cfgh"),
    key,
    version: nextVersion,
    beforeValue,
    afterValue: structuredClone(input.value),
    updatedBy: actor.fullName,
    updatedAt: nowIso,
    reason,
  });

  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: "CONFIG_CHANGED",
    target: { type: "config", id: key, label: key },
    before: { version: input.expectedVersion, value: beforeValue },
    after: { version: nextVersion, value: input.value },
    reason,
  });

  // AX-006 response.
  return { key, version: nextVersion };
}

/** Reads a config value, for store rules that must follow what operators configured. */
function configValue<K extends ConfigKey>(key: K): ConfigValueMap[K] {
  return dbState.configs[key].value as ConfigValueMap[K];
}

/* 5. Projects Ledger (Read-only) ----------------------------------------- */

export interface LedgerFilterInput {
  q?: string;
  status?: ProjectStatus | "ALL";
  category?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export function listLedgerProjects(filters: LedgerFilterInput = {}): {
  items: ProjectLedgerRow[];
  total: number;
  page: number;
  pageSize: number;
} {
  const q = (filters.q ?? "").trim().toLowerCase();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(Math.max(10, filters.pageSize ?? 25), 100);
  const fromMs = filters.from ? istDayStartMs(filters.from) : null;
  const toMs = filters.to ? istDayEndMs(filters.to) : null;

  const filtered = dbState.projects.filter((p) => {
    if (filters.status && filters.status !== "ALL" && p.status !== filters.status) return false;
    if (filters.category && filters.category !== "ALL" && p.category !== filters.category) return false;
    if (q) {
      const hay = `${p.code} ${p.title} ${p.clientName} ${p.supervisorName ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    const createdMs = new Date(p.createdAt).getTime();
    if (fromMs !== null && createdMs < fromMs) return false;
    if (toMs !== null && createdMs > toMs) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const start = (page - 1) * pageSize;
  return {
    items: sorted.slice(start, start + pageSize),
    total: sorted.length,
    page,
    pageSize,
  };
}

export function getLedgerProjectDetail(projectIdOrCode: string): ProjectLedgerDetail {
  const project = dbState.projects.find((p) => p.id === projectIdOrCode || p.code === projectIdOrCode);
  if (!project) throw adminError("Project not found.", 404);

  return {
    project,
    events: dbState.eventsByProject[project.id] ?? [],
    quotes: dbState.quotesByProject[project.id] ?? [],
    doers: dbState.doersByProject[project.id] ?? [],
    transactions: dbState.txByProject[project.id] ?? [],
    payouts: dbState.payouts.filter((po) => po.projectId === project.id),
    refunds: dbState.refunds.filter((r) => r.projectId === project.id),
    reserve: dbState.reserves.find((rs) => rs.projectId === project.id) ?? null,
    invoices: dbState.invoices.filter((inv) => inv.projectId === project.id),
    flags: dbState.flags.filter((f) => f.projectId === project.id),
    tickets: dbState.tickets.filter((t) => t.projectId === project.id),
    ratings: dbState.ratings.filter((rt) => rt.projectId === project.id),
    audit: dbState.auditLogs.filter(
      (a) => a.target.id === project.id || a.target.label === project.code,
    ),
  };
}

/* 6. Bans & Blacklist ---------------------------------------------------- */

export function banUser(
  input: { userId: string; action: "suspend" | "remove" | "reinstate"; reason: string },
  actorId: string,
): { user: DirectoryUser; payoutQueuedInr: Minor | null; pendingBalanceInr: Minor; affectedProjects: number } {
  const actor = requireAdminConsoleRole(actorId);
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw adminError("Provide a reason of at least 5 characters.", 400);
  }
  const user = dbState.users.find((u) => u.id === input.userId);
  if (!user) throw adminError("User not found.", 404);

  if (user.role !== "CLIENT" && user.role !== "DOER") {
    throw adminError("Staff cannot be banned here. Use Roles to revoke staff access.", 422);
  }

  const before = { status: user.status };
  let payoutQueuedInr: Minor | null = null;
  let affectedProjects = 0;
  const nowIso = new Date().toISOString();

  if (input.action === "suspend") {
    if (user.status === "removed") {
      throw adminError("Removed users cannot be suspended.", 422);
    }
    user.status = "suspended";
    if (user.doerProfile) user.doerProfile.availability = "away";

    appendAudit({
      actor: { id: actor.id, name: actor.fullName, role: actor.role },
      action: "USER_SUSPENDED",
      target: { type: "user", id: user.id, label: `${user.fullName} (${user.role})` },
      before,
      after: { status: "suspended" },
      reason,
    });
  } else if (input.action === "reinstate") {
    if (user.status === "removed") {
      throw adminError("Removed users cannot be reinstated directly.", 422);
    }
    user.status = "active";
    if (user.doerProfile) user.doerProfile.availability = "available";

    appendAudit({
      actor: { id: actor.id, name: actor.fullName, role: actor.role },
      action: "USER_REINSTATED",
      target: { type: "user", id: user.id, label: `${user.fullName} (${user.role})` },
      before,
      after: { status: "active" },
      reason,
    });
  } else if (input.action === "remove") {
    if (user.status === "removed") {
      throw adminError("User is already removed.", 409);
    }
    user.status = "removed";

    if (user.role === "CLIENT") {
      // Active client projects route to Support for refund or completion
      const activeClientProjects = dbState.projects.filter(
        (p) =>
          p.clientId === user.id &&
          (p.status === "awaiting_quote" ||
            p.status === "awaiting_payment" ||
            p.status === "in_progress" ||
            p.status === "in_review" ||
            p.status === "delivered"),
      );
      affectedProjects = activeClientProjects.length;
      for (const proj of activeClientProjects) {
        dbState.tickets.unshift({
          id: nextId("tkt"),
          reference: `SUP-${String(++idCounter).padStart(6, "0")}`,
          projectId: proj.id,
          projectCode: proj.code,
          userId: user.id,
          userName: user.fullName,
          category: "Account removal",
          priority: "high",
          status: "new",
          ownerName: "Devika Nair",
          resolution: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }

    if (user.role === "DOER" && user.doerProfile) {
      const dp = user.doerProfile;
      dp.availability = "away";
      dp.activeProjectCount = 0;

      // 1. Add PAN, phone, and bank hashes to blacklist
      const entries: Array<Omit<BlacklistEntry, "id" | "createdAt">> = [];
      if (dp.panHash && dp.maskedPan) {
        entries.push({
          hashType: "pan",
          maskedIdentifier: dp.maskedPan,
          hashValue: dp.panHash,
          reason,
          addedById: actor.id,
          addedByName: actor.fullName,
          addedByRole: actor.role,
          linkedUserId: user.id,
        });
      }
      entries.push({
        hashType: "phone",
        maskedIdentifier: `+91******${user.phoneE164.slice(-4)}`,
        hashValue: dp.phoneHash,
        reason,
        addedById: actor.id,
        addedByName: actor.fullName,
        addedByRole: actor.role,
        linkedUserId: user.id,
      });
      if (dp.bankHash && dp.maskedBankOrUpi) {
        entries.push({
          hashType: "bank",
          maskedIdentifier: dp.maskedBankOrUpi,
          hashValue: dp.bankHash,
          reason,
          addedById: actor.id,
          addedByName: actor.fullName,
          addedByRole: actor.role,
          linkedUserId: user.id,
        });
      }
      for (const e of entries) {
        if (!dbState.blacklist.some((b) => b.hashValue === e.hashValue && b.hashType === e.hashType)) {
          dbState.blacklist.unshift({ ...e, id: nextId("bl"), createdAt: nowIso });
        }
      }

      // 2. Pay out outstanding cleared balance (FR-AX-006, BR-037)
      const cleared = dp.balanceAvailableInr;
      if (cleared > 0) {
        const tdsCfg = configValue("tds");
        const tds = computeCumulativeTds(
          cleared,
          dp.fyPaidTotalInr,
          dp.fyTdsDeductedInr,
          tdsCfg.ratePct,
          tdsCfg.annualThresholdInrMinor,
        );
        payoutQueuedInr = cleared;
        dp.balanceAvailableInr = 0;
        dp.fyPaidTotalInr += cleared;
        dp.fyTdsDeductedInr += tds.tdsPaise;

        dbState.payouts.unshift({
          id: nextId("pout"),
          kind: "BALANCE_SETTLEMENT",
          recipientId: user.id,
          recipientCode: dp.doerCode,
          recipientName: user.fullName,
          projectId: null,
          projectCode: null,
          status: "awaiting_execution",
          grossPaise: cleared,
          tdsPaise: tds.tdsPaise,
          netPaise: tds.netPaise,
          financialYear: getFinancialYear(nowIso),
          utr: null,
          executedByName: null,
          eligibleAt: nowIso,
          processedAt: null,
        });
      }

      // 3. Reassign active doer projects back to supervisor sourcing queue
      for (const proj of dbState.projects) {
        if (proj.status !== "in_progress" && proj.status !== "in_review") continue;
        const allocs = dbState.doersByProject[proj.id] ?? [];
        const match = allocs.find((a) => a.doerId === user.id && (a.status === "accepted" || a.status === "offered"));
        if (match) {
          match.status = "removed";
          proj.currentQueue = "sourcing";
          proj.queueEnteredAt = nowIso;
          // The project keeps its status (a project in review stays in review); only the doer slot is reopened.
          affectedProjects += 1;
        }
      }
    }

    appendAudit({
      actor: { id: actor.id, name: actor.fullName, role: actor.role },
      action: "USER_REMOVED",
      target: { type: "user", id: user.id, label: `${user.fullName} (${user.doerProfile?.doerCode ?? user.role})` },
      before,
      after: {
        status: "removed",
        payoutQueuedInr,
        // Money not yet cleared stays owed to the doer and is paid when it clears (PRD 12.3).
        pendingBalanceInr: user.doerProfile?.balancePendingInr ?? 0,
        affectedProjects,
      },
      reason,
    });
  }

  dbState.banHistory.unshift({
    id: nextId("bh"),
    userId: user.id,
    action: input.action,
    reason,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    payoutQueuedInr,
    createdAt: nowIso,
  });

  return {
    user,
    payoutQueuedInr,
    pendingBalanceInr: input.action === "remove" ? (user.doerProfile?.balancePendingInr ?? 0) : 0,
    affectedProjects,
  };
}

export function listBlacklist(): BlacklistEntry[] {
  return dbState.blacklist;
}

export function addBlacklistEntry(
  input: { hashType: "pan" | "phone" | "bank"; rawIdentifier: string; reason: string },
  actorId: string,
): BlacklistEntry {
  const actor = requireAdminConsoleRole(actorId);
  const raw = input.rawIdentifier.trim();
  const reason = input.reason.trim();
  if (!raw || reason.length < 5) {
    throw adminError("Identifier and reason (min 5 characters) are required.", 400);
  }
  const masked =
    input.hashType === "pan"
      ? `${raw.slice(0, 2).toUpperCase()}XXXX${raw.slice(-4).toUpperCase()}`
      : input.hashType === "phone"
        ? `******${raw.slice(-4)}`
        : raw.includes("@")
          ? `${raw.slice(0, 2)}***@${raw.split("@")[1]}`
          : `XXXX${raw.slice(-4)}`;

  const entry: BlacklistEntry = {
    id: nextId("bl"),
    hashType: input.hashType,
    maskedIdentifier: masked,
    hashValue: simpleHash(`${input.hashType.toUpperCase()}:${input.hashType === "pan" ? raw.toUpperCase() : raw}`),
    reason,
    addedById: actor.id,
    addedByName: actor.fullName,
    addedByRole: actor.role,
    createdAt: new Date().toISOString(),
    linkedUserId: null,
  };
  dbState.blacklist.unshift(entry);
  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: "BLACKLIST_ADDED",
    target: { type: "blacklist", id: entry.id, label: `${entry.hashType.toUpperCase()} ${entry.maskedIdentifier}` },
    before: null,
    after: { hashType: entry.hashType, maskedIdentifier: entry.maskedIdentifier },
    reason,
  });
  return entry;
}

export function removeBlacklistEntry(id: string, reason: string | undefined, actorId: string): void {
  const actor = requireAdminConsoleRole(actorId);
  const cleanReason = (reason ?? "").trim();
  if (cleanReason.length > 0 && cleanReason.length < 5) {
    throw adminError("Provide a reason of at least 5 characters to remove a blacklist entry.", 400);
  }
  const index = dbState.blacklist.findIndex((b) => b.id === id);
  if (index === -1) throw adminError("Blacklist entry not found.", 404);
  const [removed] = dbState.blacklist.splice(index, 1);
  if (!removed) return;

  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: "BLACKLIST_REMOVED",
    target: { type: "blacklist", id: removed.id, label: `${removed.hashType.toUpperCase()} ${removed.maskedIdentifier}` },
    before: { hashType: removed.hashType, maskedIdentifier: removed.maskedIdentifier },
    after: null,
    reason: cleanReason || null,
  });
}

/* 7. Profit & Loss ------------------------------------------------------- */

/**
 * Days of each calendar month covered by an inclusive YYYY-MM-DD range. Manual monthly costs are
 * pro-rated by these days, so a custom range that touches part of a month gets part of its salaries.
 */
function monthCoverage(fromIso: string, toIso: string): Array<{ month: string; days: number; daysInMonth: number }> {
  const out: Array<{ month: string; days: number; daysInMonth: number }> = [];
  const start = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10));
  const end = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10));
  for (let ms = start; ms <= end; ms += DAY) {
    const d = new Date(ms);
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const last = out[out.length - 1];
    if (last && last.month === month) last.days += 1;
    else out.push({ month, days: 1, daysInMonth: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() });
  }
  return out;
}

function getCategoryLabel(slug: string): string {
  const cats = configValue("categories");
  const match = cats.find((c) => c.slug === normalizeCategorySlug(slug));
  return match?.label ?? slug;
}

export function getPnlReport(params: {
  from: string;
  to: string;
  groupBy: PnlGroupBy;
}): PnlReport {
  const fromMs = istDayStartMs(params.from);
  const toMs = istDayEndMs(params.to);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
    throw adminError("Start date must be on or before the end date.", 400);
  }

  const inRangeProjects = dbState.projects.filter((p) => {
    if (!p.paidAt || p.paidInr <= 0) return false;
    const ms = new Date(p.paidAt).getTime();
    return ms >= fromMs && ms <= toMs;
  });

  let grossRevenue = 0;
  let refunds = 0;
  let doerCost = 0;
  let supervisorShare = 0;
  let paymentProcessing = 0;
  let chargebacks = 0;
  let creditsRedeemed = 0;

  const currencies = new Set<Currency>();

  for (const p of inRangeProjects) {
    currencies.add(p.quoteCurrency);
    grossRevenue += p.paidInr;
    refunds += p.refundedInr;
    doerCost += p.doerCostInr;
    supervisorShare += p.supervisorShareInr;
    paymentProcessing += p.gatewayFeeInr;
    chargebacks += p.chargebackInr;
    creditsRedeemed += p.creditsRedeemedInr;
  }

  const netRevenue = grossRevenue - refunds;
  const grossMargin =
    netRevenue - doerCost - supervisorShare - paymentProcessing - chargebacks - creditsRedeemed;

  const coverage = monthCoverage(params.from, params.to);
  let salaries = 0;
  let otherOpex = 0;
  for (const c of coverage) {
    const manual = dbState.manualPnl[c.month];
    if (!manual) continue;
    // Whole months count in full; part months are pro-rated by day (integer paise).
    salaries += Math.round((manual.salariesInrMinor * c.days) / c.daysInMonth);
    otherOpex += Math.round((manual.otherOpexInrMinor * c.days) / c.daysInMonth);
  }
  const netMargin = grossMargin - salaries - otherOpex;

  const buildBreakdown = (groupBy: PnlGroupBy): PnlBreakdownRow[] => {
    const groups = new Map<
      string,
      { label: string; projects: number; grossRevenue: Minor; netRevenue: Minor; doerCost: Minor; supervisorShare: Minor; feesAndCredits: Minor }
    >();

    for (const p of inRangeProjects) {
      let key = "unknown";
      let label = "Unknown";
      if (groupBy === "category") {
        key = p.category;
        label = getCategoryLabel(p.category);
      } else if (groupBy === "supervisor") {
        key = p.supervisorId ?? "unassigned";
        label = p.supervisorName ?? "Unassigned";
      } else if (groupBy === "currency") {
        key = p.quoteCurrency;
        label = p.quoteCurrency;
      } else if (groupBy === "urgency") {
        key = p.urgency;
        label = p.urgency.charAt(0).toUpperCase() + p.urgency.slice(1);
      } else if (groupBy === "doerLevel") {
        const alloc = (dbState.doersByProject[p.id] ?? [])[0];
        key = alloc ? `level-${alloc.levelAtOffer}` : "unassigned";
        label = alloc ? `Level ${alloc.levelAtOffer}` : "No doer assigned";
      } else if (groupBy === "acquisitionSource") {
        key = p.acquisitionSource.toLowerCase();
        label = p.acquisitionSource;
      }

      const acc = groups.get(key) ?? {
        label,
        projects: 0,
        grossRevenue: 0,
        netRevenue: 0,
        doerCost: 0,
        supervisorShare: 0,
        feesAndCredits: 0,
      };
      acc.projects += 1;
      acc.grossRevenue += p.paidInr;
      acc.netRevenue += p.paidInr - p.refundedInr;
      acc.doerCost += p.doerCostInr;
      acc.supervisorShare += p.supervisorShareInr;
      acc.feesAndCredits += p.gatewayFeeInr + p.chargebackInr + p.creditsRedeemedInr;
      groups.set(key, acc);
    }

    const performance = (supervisorId: string): { onTimePct: number | null; avgRating: number | null } => {
      const delivered = inRangeProjects.filter((p) => p.supervisorId === supervisorId && p.deliveredAt && p.deadlineUtc);
      const onTime = delivered.filter((p) => p.deliveredAt! <= p.deadlineUtc!).length;
      const projIds = new Set(inRangeProjects.filter((p) => p.supervisorId === supervisorId).map((p) => p.id));
      const stars = dbState.ratings.filter((r) => r.subjectType === "SUPERVISOR" && projIds.has(r.projectId)).map((r) => r.stars);
      return {
        onTimePct: delivered.length ? Math.round((onTime / delivered.length) * 1000) / 10 : null,
        avgRating: stars.length ? Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10 : null,
      };
    };

    return [...groups.entries()]
      .map(([key, g]) => {
        const rowGrossMargin = g.netRevenue - g.doerCost - g.supervisorShare - g.feesAndCredits;
        return {
          ...(groupBy === "supervisor" && key !== "unassigned" ? performance(key) : {}),
          key,
          label: g.label,
          projects: g.projects,
          grossRevenue: g.grossRevenue,
          doerCost: g.doerCost,
          supervisorShare: g.supervisorShare,
          grossMargin: rowGrossMargin,
          marginPct: marginPctValue(rowGrossMargin, g.netRevenue),
        };
      })
      .sort((a, b) => b.grossRevenue - a.grossRevenue);
  };

  // Monthly trend across the last 4 distinct months in dataset
  const allMonthKeys = [...new Set(dbState.projects.filter((p) => p.paidAt).map((p) => getMonthKey(p.paidAt!)))].sort();
  const monthlyTrend: PnlMonthlyTrendPoint[] = allMonthKeys.slice(-6).map((m) => {
    const mProjs = dbState.projects.filter((p) => p.paidAt && getMonthKey(p.paidAt) === m);
    let mNet = 0;
    let mCosts = 0;
    for (const p of mProjs) {
      mNet += p.paidInr - p.refundedInr;
      mCosts += p.doerCostInr + p.supervisorShareInr + p.gatewayFeeInr + p.chargebackInr + p.creditsRedeemedInr;
    }
    const mGrossMargin = mNet - mCosts;
    const manual = dbState.manualPnl[m];
    const mNetMargin = mGrossMargin - (manual?.salariesInrMinor ?? 0) - (manual?.otherOpexInrMinor ?? 0);
    const [yr, mo] = m.split("-");
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const label = `${monthNames[Math.max(0, Number.parseInt(mo ?? "1", 10) - 1)]} ${yr}`;
    return { month: m, label, netRevenue: mNet, grossMargin: mGrossMargin, netMargin: mNetMargin };
  });

  return {
    period: { from: params.from, to: params.to, key: coverage[0]?.month ?? getMonthKey(Date.now()), label: `${params.from} to ${params.to}` },
    currenciesPresent: [...currencies],
    totals: {
      grossRevenue,
      refunds,
      netRevenue,
      doerCost,
      supervisorShare,
      paymentProcessing,
      chargebacks,
      creditsRedeemed,
      grossMargin,
      salaries,
      otherOpex,
      netMargin,
    },
    breakdown: buildBreakdown(params.groupBy),
    monthlyTrend,
    categoryMarginSeries: buildBreakdown("category"),
  };
}

export function updateManualPnl(
  input: { period: string; salariesInrMinor: Minor; otherOpexInrMinor: Minor; reason?: string },
  actorId: string,
) {
  const actor = requireAdminConsoleRole(actorId);
  // AX-002's PUT body has no reason yet. When one is sent it must say something.
  const reason = input.reason === undefined ? null : input.reason.trim();
  if (reason !== null && reason.length < 3) {
    throw adminError("Give a short reason of at least 3 characters.", 400);
  }
  if (!/^\d{4}-\d{2}$/.test(input.period)) {
    throw adminError("Period must be YYYY-MM.", 400);
  }
  if (
    !Number.isInteger(input.salariesInrMinor) ||
    !Number.isInteger(input.otherOpexInrMinor) ||
    input.salariesInrMinor < 0 ||
    input.otherOpexInrMinor < 0
  ) {
    throw adminError("Costs cannot be negative.", 400);
  }
  const before = dbState.manualPnl[input.period] ?? { salariesInrMinor: 0, otherOpexInrMinor: 0 };
  const nowIso = new Date().toISOString();
  dbState.manualPnl[input.period] = {
    period: input.period,
    salariesInrMinor: Math.trunc(input.salariesInrMinor),
    otherOpexInrMinor: Math.trunc(input.otherOpexInrMinor),
    updatedByName: actor.fullName,
    updatedAt: nowIso,
  };
  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: "PNL_MANUAL_COST_UPDATED",
    target: { type: "pnl", id: input.period, label: `P&L ${input.period}` },
    before: { salariesInrMinor: before.salariesInrMinor, otherOpexInrMinor: before.otherOpexInrMinor },
    after: { salariesInrMinor: input.salariesInrMinor, otherOpexInrMinor: input.otherOpexInrMinor },
    reason,
  });
  return dbState.manualPnl[input.period]!;
}

export function listManualPnlEntries() {
  return Object.values(dbState.manualPnl).sort((a, b) => (a.period < b.period ? 1 : -1));
}

/* 8. Financial Exports (AX-008) ------------------------------------------- */

export { escapeCsv } from "@/lib/export-file";

const rupees = (paise: Minor) => (paise / 100).toFixed(2);

export interface ExportParams {
  type: ExportType;
  from: string;
  to: string;
  format: ExportFormat;
}

/**
 * Builds the rows for one export. Dates are IST calendar days. Shared by the demo download and
 * the tests, so what is tested is what is downloaded.
 */
export function buildExportTable(params: Omit<ExportParams, "format">): { table: ExportTable; containsPan: boolean } {
  const fromMs = istDayStartMs(params.from);
  const toMs = istDayEndMs(params.to);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
    throw adminError("Start date must be on or before the end date.", 400);
  }
  const inRange = (iso: string | null | undefined) => {
    if (!iso) return false;
    const ms = new Date(iso).getTime();
    return ms >= fromMs && ms <= toMs;
  };
  const paidInRange = dbState.projects.filter((p) => p.paidInr > 0 && inRange(p.paidAt));
  const sheetName = params.type;

  if (params.type === "ledger") {
    return {
      containsPan: false,
      table: {
        sheetName,
        headers: ["Project", "Category", "Status", "Quote (INR)", "Paid (INR)", "Refunded (INR)", "Doer cost (INR)", "Supervisor share (INR)", "Gateway fee (INR)", "Credits (INR)", "Margin (INR)", "Paid at (UTC)"],
        rows: paidInRange.map((p) => [
          p.code,
          p.category,
          p.status,
          rupees(p.quoteAmountInr ?? 0),
          rupees(p.paidInr),
          rupees(p.refundedInr),
          rupees(p.doerCostInr),
          rupees(p.supervisorShareInr),
          rupees(p.gatewayFeeInr),
          rupees(p.creditsRedeemedInr),
          rupees(p.marginInr),
          p.paidAt ?? "",
        ]),
      },
    };
  }

  if (params.type === "tds") {
    // AX-008: one row per doer per quarter, 194J doer payouts only (no supervisor shares),
    // full PAN only inside this file.
    const groups = new Map<string, { code: string; name: string; pan: string; fy: string; quarter: string; gross: Minor; tds: Minor; net: Minor }>();
    for (const po of dbState.payouts) {
      if (po.status !== "processed" || !inRange(po.processedAt)) continue;
      if (po.kind === "SUPERVISOR_SHARE") continue;
      const user = dbState.users.find((u) => u.id === po.recipientId);
      if (!user || user.role !== "DOER") continue;
      const q = getFyQuarter(po.processedAt!);
      const key = `${po.recipientId}|${q.fy}|${q.quarter}`;
      const cur = groups.get(key) ?? {
        code: po.recipientCode ?? user.doerProfile?.doerCode ?? po.recipientId,
        name: user.fullName,
        pan: dbState.piiVault[user.id]?.pan ?? "PAN NOT ON FILE",
        fy: q.fy,
        quarter: `Q${q.quarter}`,
        gross: 0,
        tds: 0,
        net: 0,
      };
      cur.gross += po.grossPaise;
      cur.tds += po.tdsPaise;
      cur.net += po.netPaise;
      groups.set(key, cur);
    }
    const tdsCfg = configValue("tds");
    const rows = [...groups.values()]
      .sort((a, b) => (a.fy + a.quarter + a.code).localeCompare(b.fy + b.quarter + b.code))
      .map((d) => [d.code, d.name, d.pan, tdsCfg.section, d.fy, d.quarter, rupees(d.gross), rupees(d.tds), rupees(d.net)]);
    return {
      containsPan: true,
      table: {
        sheetName,
        headers: ["Doer code", "Name", "PAN", "Section", "Financial year", "Quarter", "Gross paid (INR)", "TDS (INR)", "Net paid (INR)"],
        rows,
      },
    };
  }

  if (params.type === "gst") {
    const invs = dbState.invoices.filter((inv) => inRange(inv.issuedAt));
    return {
      containsPan: false,
      table: {
        sheetName,
        headers: ["Invoice", "Type", "Supply", "Project", "Client GSTIN", "Place of supply", "Taxable (INR)", "CGST (INR)", "SGST (INR)", "IGST (INR)", "Total (INR)", "Issued at (UTC)"],
        rows: invs.map((inv) => [
          inv.number,
          inv.type,
          inv.isExport ? "EXPORT" : inv.clientGstin ? "B2B" : "B2C",
          inv.projectCode,
          inv.clientGstin ?? "",
          inv.placeOfSupply,
          rupees(inv.taxableMinor),
          rupees(inv.cgstMinor),
          rupees(inv.sgstMinor),
          rupees(inv.igstMinor),
          rupees(inv.totalInrPaise),
          inv.issuedAt,
        ]),
      },
    };
  }

  if (params.type === "reconciliation") {
    // Matched on cash actually captured (quote minus credits), which is what Razorpay settles.
    return {
      containsPan: false,
      table: {
        sheetName,
        headers: ["Project", "Razorpay payment", "Captured (INR)", "Gateway fee (INR)", "Refunded (INR)", "Net settled (INR)", "Match"],
        rows: paidInRange.map((p) => {
          const pay = (dbState.txByProject[p.id] ?? []).find((t) => t.type === "CLIENT_PAYMENT");
          const captured = pay?.inrEquivalentPaise ?? p.paidInr - p.creditsRedeemedInr;
          return [
            p.code,
            pay?.providerRef ?? "",
            rupees(captured),
            rupees(p.gatewayFeeInr),
            rupees(p.refundedInr),
            rupees(captured - p.gatewayFeeInr - p.refundedInr),
            pay ? "MATCHED" : "MISSING PAYMENT",
          ];
        }),
      },
    };
  }

  if (params.type === "payouts") {
    const pos = dbState.payouts.filter((po) => inRange(po.processedAt ?? po.eligibleAt));
    return {
      containsPan: false,
      table: {
        sheetName,
        headers: ["Payout", "Kind", "Recipient code", "Recipient", "Project", "Status", "Gross (INR)", "TDS (INR)", "Net (INR)", "UTR", "Processed at (UTC)"],
        rows: pos.map((po) => [
          po.id,
          po.kind,
          po.recipientCode ?? "",
          po.recipientName,
          po.projectCode ?? "",
          po.status,
          rupees(po.grossPaise),
          rupees(po.tdsPaise),
          rupees(po.netPaise),
          po.utr ?? "",
          po.processedAt ?? "",
        ]),
      },
    };
  }

  if (params.type === "invoices") {
    const invs = dbState.invoices.filter((inv) => inRange(inv.issuedAt));
    return {
      containsPan: false,
      table: {
        sheetName,
        headers: ["Invoice", "Type", "Financial year", "Project", "Total (INR)", "Issued at (UTC)"],
        rows: invs.map((inv) => [inv.number, inv.type, inv.financialYear, inv.projectCode, rupees(inv.totalInrPaise), inv.issuedAt]),
      },
    };
  }

  const logs = dbState.auditLogs.filter((a) => inRange(a.at));
  return {
    containsPan: false,
    table: {
      sheetName,
      headers: ["Audit id", "Time (UTC)", "Actor", "Actor role", "Action", "Target type", "Target id", "Reason", "IP"],
      rows: logs.map((a) => [a.id, a.at, a.actor.name, a.actor.role, a.action, a.target.type, a.target.id, a.reason ?? "", a.ip]),
    },
  };
}

interface DemoExportJob {
  blob: Blob;
  filename: string;
  polls: number;
  createdAt: string;
}

const exportJobs = new Map<string, DemoExportJob>();
/** Above this many rows the demo answers like AX-008 does for large ranges: 202 and a job. */
const EXPORT_JOB_ROW_THRESHOLD = 60;

export function startExportJob(params: ExportParams, actorId: string): ExportStartResult {
  const actor = requireAdminConsoleRole(actorId);
  const { table, containsPan } = buildExportTable(params);
  const filename = `assignx-${params.type}-${params.from}-to-${params.to}.${params.format}`;
  const exportId = nextId("exp");

  // Every export is audited; the TDS file carries PAN and is audited as a PII export.
  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: containsPan ? "EXPORT_PII" : "EXPORT_CREATED",
    target: { type: "export", id: exportId, label: `${params.type} ${params.from} to ${params.to}` },
    before: null,
    after: { type: params.type, format: params.format, from: params.from, to: params.to, rowCount: table.rows.length, containsPan },
    reason: containsPan ? "TDS export with PAN for Form 26Q" : null,
  });

  const blob = buildExportBlob(table, params.format);
  if (table.rows.length > EXPORT_JOB_ROW_THRESHOLD) {
    exportJobs.set(exportId, { blob, filename, polls: 0, createdAt: new Date().toISOString() });
    return { kind: "job", exportId };
  }
  return { kind: "file", blob, filename };
}

/** AX-008 job poll: `{ status, url, expiresAt }`. The demo is ready on the second poll. */
export function pollExportJob(exportId: string): ExportJobStatus {
  const job = exportJobs.get(exportId);
  if (!job) throw adminError("Export not found.", 404);
  job.polls += 1;
  if (job.polls < 2) return { status: "processing", url: null, expiresAt: null };
  const url = typeof URL.createObjectURL === "function" ? URL.createObjectURL(job.blob) : `blob:demo/${exportId}`;
  return { status: "ready", url, expiresAt: new Date(Date.now() + 15 * MINUTE).toISOString() };
}

/** Demo only: the filename the job will download as (a real server sets Content-Disposition). */
export function demoExportFilename(exportId: string): string | null {
  return exportJobs.get(exportId)?.filename ?? null;
}

/* 9. People Directory ---------------------------------------------------- */

export function listPeople(params: {
  q?: string;
  role?: UserRole | "ALL";
  status?: "active" | "suspended" | "removed" | "ALL";
  page?: number;
  pageSize?: number;
}) {
  const q = (params.q ?? "").trim().toLowerCase();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(Math.max(10, params.pageSize ?? 25), 100);

  // Allow searching by project code AX-xxxxxx to jump straight to linked client/doer/supervisor
  let matchedUserIdsByProject: Set<string> | null = null;
  if (q && /^ax-\d+/.test(q)) {
    matchedUserIdsByProject = new Set<string>();
    for (const proj of dbState.projects) {
      if (proj.code.toLowerCase().includes(q)) {
        matchedUserIdsByProject.add(proj.clientId);
        if (proj.supervisorId) matchedUserIdsByProject.add(proj.supervisorId);
        for (const d of dbState.doersByProject[proj.id] ?? []) {
          matchedUserIdsByProject.add(d.doerId);
        }
      }
    }
  }

  const filtered = dbState.users.filter((u) => {
    if (params.role && params.role !== "ALL" && u.role !== params.role) return false;
    if (params.status && params.status !== "ALL" && u.status !== params.status) return false;
    if (q) {
      if (matchedUserIdsByProject && matchedUserIdsByProject.has(u.id)) return true;
      const hay = `${u.fullName} ${u.email} ${u.phoneE164} ${u.doerProfile?.doerCode ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    pageSize,
  };
}

export function getPersonDetail(userId: string): PersonDetail {
  const user = dbState.users.find((u) => u.id === userId);
  if (!user) throw adminError("User not found.", 404);

  const projects = dbState.projects.filter(
    (p) =>
      p.clientId === user.id ||
      p.supervisorId === user.id ||
      p.qqdId === user.id ||
      (dbState.doersByProject[p.id] ?? []).some((d) => d.doerId === user.id),
  );

  const projIds = new Set(projects.map((p) => p.id));
  return {
    user,
    projects: projects.slice(0, 25),
    flags: dbState.flags.filter((f) => projIds.has(f.projectId)),
    tickets: dbState.tickets.filter((t) => t.userId === user.id || (t.projectId && projIds.has(t.projectId))),
    payouts: dbState.payouts.filter((po) => po.recipientId === user.id),
    bans: dbState.banHistory.filter((b) => b.userId === user.id),
    auditExcerpts: dbState.auditLogs.filter((a) => a.target.id === user.id || a.actor.id === user.id).slice(0, 25),
  };
}

export function unmaskPersonPii(userId: string, reason: string, actorId: string): PersonPiiReveal {
  const actor = requireAdminConsoleRole(actorId);
  const cleanReason = reason.trim();
  if (cleanReason.length < 5) {
    throw adminError("Provide a reason of at least 5 characters to view unmasked PII.", 400);
  }
  const user = dbState.users.find((u) => u.id === userId);
  if (!user) throw adminError("User not found.", 404);

  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: "PII_VIEWED",
    target: { type: "user", id: user.id, label: `${user.fullName} (${user.doerProfile?.doerCode ?? user.role})` },
    before: { masked: true },
    after: { fieldsViewed: ["pan", "payout_account"] },
    reason: cleanReason,
  });

  const vault = dbState.piiVault[user.id];
  if (user.doerProfile && vault) {
    return {
      panNumber: vault.pan,
      bankAccountOrUpi: vault.account,
      ifscOrHandle: vault.ifscOrHandle,
      documentsNote: "The PAN card image was deleted after verification. Only the number and its hash are kept.",
    };
  }

  return {
    panNumber: null,
    bankAccountOrUpi: null,
    ifscOrHandle: null,
    documentsNote: "No PAN or payout account on file for this account.",
  };
}

/* 10. Analytics (Brand-isolated, zero PII/briefs) ------------------------- */

function hoursBetweenMedian(pairs: Array<[string | null, string | null]>): number | null {
  const hours = pairs
    .filter((x): x is [string, string] => Boolean(x[0] && x[1]))
    .map(([a, b]) => (Date.parse(b) - Date.parse(a)) / 3_600_000)
    .filter((h) => h >= 0)
    .sort((x, y) => x - y);
  if (hours.length === 0) return null;
  const mid = Math.floor(hours.length / 2);
  const median = hours.length % 2 ? hours[mid]! : (hours[mid - 1]! + hours[mid]!) / 2;
  return Math.round(median * 10) / 10;
}

function toFunnel(steps: Array<{ step: string; count: number; medianHoursToNext: number | null }>): FunnelStep[] {
  return steps.map((s, i) => {
    const prev = i === 0 ? s.count : steps[i - 1]!.count;
    const dropOffPct = prev > 0 ? Math.round(((prev - s.count) / prev) * 1000) / 10 : 0;
    return { ...s, dropOffPct };
  });
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

/**
 * Demo analytics, derived from the seeded records and limited to the chosen IST date range.
 * Server-side counts only (no titles, briefs, chat or file names), per brand, never combined.
 */
export function getAnalyticsReport(params: { brand: BrandKey; from: string; to: string }): AnalyticsReport {
  const fromMs = istDayStartMs(params.from);
  const toMs = istDayEndMs(params.to);
  const inRange = (iso: string | null | undefined) => {
    if (!iso) return false;
    const t = Date.parse(iso);
    return t >= fromMs && t <= toMs;
  };
  const months = monthCoverage(params.from, params.to).map((m) => m.month);

  if (params.brand === "assignx") {
    const projects = dbState.projects.filter((p) => inRange(p.createdAt));
    const quoted = projects.filter((p) => p.quoteAmountInr !== null);
    const paid = projects.filter((p) => p.paidAt !== null);
    const delivered = projects.filter((p) => p.deliveredAt !== null);
    const approved = projects.filter((p) => p.approvedAt !== null);
    const funnel = toFunnel([
      { step: "Tasks submitted", count: projects.length, medianHoursToNext: hoursBetweenMedian(quoted.map((p) => [p.createdAt, quoteTimeFor(p.id)])) },
      { step: "Quoted", count: quoted.length, medianHoursToNext: hoursBetweenMedian(paid.map((p) => [quoteTimeFor(p.id), p.paidAt])) },
      { step: "Paid", count: paid.length, medianHoursToNext: hoursBetweenMedian(delivered.map((p) => [p.paidAt, p.deliveredAt])) },
      { step: "Delivered", count: delivered.length, medianHoursToNext: hoursBetweenMedian(approved.map((p) => [p.deliveredAt, p.approvedAt])) },
      { step: "Approved", count: approved.length, medianHoursToNext: null },
    ]);

    // A client joins the cohort of the month they first submitted a task.
    const firstByClient = new Map<string, string>();
    for (const p of [...dbState.projects].sort((x, y) => x.createdAt.localeCompare(y.createdAt))) {
      if (!firstByClient.has(p.clientId)) firstByClient.set(p.clientId, p.createdAt);
    }
    const cohorts: MonthlyCohortRow[] = months.map((month) => {
      const clients = [...firstByClient.entries()].filter(([, at]) => toIstIsoDate(Date.parse(at)).slice(0, 7) === month && inRange(at)).map(([id]) => id);
      const converted = clients.filter((id) => dbState.projects.some((p) => p.clientId === id && p.paidAt));
      const repeat = converted.filter((id) => dbState.projects.filter((p) => p.clientId === id && p.paidAt).length > 1);
      return {
        month,
        label: new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }),
        acquired: clients.length,
        converted: converted.length,
        conversionPct: pct(converted.length, clients.length),
        repeatClients: repeat.length,
        retentionPct: pct(repeat.length, converted.length),
      };
    });

    const sources = new Map<string, { clients: Set<string>; paid: Set<string> }>();
    for (const p of projects) {
      const g = sources.get(p.acquisitionSource) ?? { clients: new Set(), paid: new Set() };
      g.clients.add(p.clientId);
      if (p.paidAt) g.paid.add(p.clientId);
      sources.set(p.acquisitionSource, g);
    }
    const bySource: AcquisitionSourceRow[] = [...sources.entries()]
      .map(([source, g]) => ({ source, clients: g.clients.size, converted: g.paid.size, conversionPct: pct(g.paid.size, g.clients.size) }))
      .sort((x, y) => y.clients - x.clients);

    return { brand: "assignx", from: params.from, to: params.to, funnel, cohorts, bySource, externalDashboards: [] };
  }

  // Dolancer: doers who signed up in range, never joined with client data.
  const allocations = Object.values(dbState.doersByProject).flat();
  const doers = dbState.users.filter((u) => u.role === "DOER" && inRange(u.createdAt));
  const submitted = doers.filter((u) => u.doerProfile && u.doerProfile.verificationStatus !== "unverified");
  const verified = doers.filter((u) => u.doerProfile?.verificationStatus === "verified");
  const accepted = verified.filter((u) => allocations.some((a) => a.doerId === u.id && a.status !== "offered" && a.status !== "declined" && a.status !== "expired"));
  const completed = accepted.filter((u) => allocations.some((a) => a.doerId === u.id && a.status === "completed"));
  const funnel = toFunnel([
    { step: "Signed up", count: doers.length, medianHoursToNext: null },
    { step: "Sent documents", count: submitted.length, medianHoursToNext: null },
    { step: "Verified", count: verified.length, medianHoursToNext: null },
    { step: "First task accepted", count: accepted.length, medianHoursToNext: null },
    { step: "First task approved", count: completed.length, medianHoursToNext: null },
  ]);
  const cohorts: MonthlyCohortRow[] = months.map((month) => {
    const joined = doers.filter((u) => toIstIsoDate(Date.parse(u.createdAt)).slice(0, 7) === month);
    const working = joined.filter((u) => allocations.some((a) => a.doerId === u.id && a.status === "completed"));
    const repeat = working.filter((u) => allocations.filter((a) => a.doerId === u.id && a.status === "completed").length > 1);
    return {
      month,
      label: new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }),
      acquired: joined.length,
      converted: working.length,
      conversionPct: pct(working.length, joined.length),
      repeatClients: repeat.length,
      retentionPct: pct(repeat.length, working.length),
    };
  });
  return { brand: "dolancer", from: params.from, to: params.to, funnel, cohorts, bySource: [], externalDashboards: [] };
}

/** When the first quote was set for a project, from the quote history. */
function quoteTimeFor(projectId: string): string | null {
  const quotes = dbState.quotesByProject[projectId] ?? [];
  const sorted = [...quotes].sort((a, b) => a.setAt.localeCompare(b.setAt));
  return sorted[0]?.setAt ?? null;
}
