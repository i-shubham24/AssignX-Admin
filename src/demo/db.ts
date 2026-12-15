import {
  QUEUE_META,
  normalizeCategorySlug,
} from "@/lib/config";
import { DAY, MINUTE, getFinancialYear, getMonthKey } from "@/lib/datetime";
import { computeCumulativeTds } from "@/lib/margin";
import { marginPctValue, type Currency, type Minor } from "@/lib/money";
import { adminError } from "@/lib/user-error";
import type {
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
  ExportJob,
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
const exportJobs = new Map<string, ExportJob>();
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

  const slaCfg = dbState.configs.sla_targets.value as ConfigValueMap["sla_targets"];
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

  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  const currentMonth = getMonthKey(nowMs);
  let todayInrMinor = 0;
  let monthInrMinor = 0;
  let capturedCountToday = 0;
  let capturedCountMonth = 0;

  for (const p of dbState.projects) {
    if (!p.paidAt || p.paidInr <= 0) continue;
    if (p.paidAt.slice(0, 10) === todayIso) {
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
  const fromMs = filters.from ? new Date(`${filters.from}T00:00:00.000Z`).getTime() : null;
  const toMs = filters.to ? new Date(`${filters.to}T23:59:59.999Z`).getTime() : null;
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

    if (clash && (clash.role === "CLIENT" || clash.role === "DOER")) {
      throw adminError(
        `This email or phone is already registered as a ${clash.role.toLowerCase()}. Cross-surface identity policy prevents promoting clients or doers to staff.`,
        409,
        "CROSS_SURFACE",
      );
    }

    if (clash) {
      if ((clash.role === "ADMIN" || clash.role === "QQD" || clash.role === "FOUNDER") && actor.role !== "FOUNDER") {
        throw adminError("Only the founder can modify QQD or Admin accounts.", 403);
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
  if (target.role === "FOUNDER") {
    const activeFounders = dbState.users.filter((u) => u.role === "FOUNDER" && u.status === "active");
    if (activeFounders.length <= 1) {
      throw adminError("Cannot revoke the last active founder.", 422, "LAST_FOUNDER");
    }
  }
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
  input: { value: ConfigValueMap[K]; expectedVersion: number; reason: string },
  actorId: string,
): ConfigEntry<K> {
  const actor = requireAdminConsoleRole(actorId);
  if (key === "revenue_split" && actor.role !== "FOUNDER") {
    throw adminError("Only the founder can edit the revenue split.", 403);
  }
  const current = dbState.configs[key] as ConfigEntry<K> | undefined;
  if (!current) throw adminError("Configuration key not found.", 404);
  if (input.expectedVersion !== current.version) {
    throw adminError("Someone changed this. Reload to see their version.", 409, "VERSION_CONFLICT");
  }
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw adminError("Provide a short reason for this configuration change.", 400);
  }

  // Validate key invariants
  if (key === "revenue_split") {
    const split = input.value as ConfigValueMap["revenue_split"];
    if (
      !Number.isFinite(split.supervisorPct) ||
      !Number.isFinite(split.doerPct) ||
      !Number.isFinite(split.platformPct) ||
      split.supervisorPct < 0 ||
      split.doerPct < 0 ||
      split.platformPct < 0
    ) {
      throw adminError("Split percentages must be non-negative numbers.", 400);
    }
    if (split.supervisorPct + split.doerPct + split.platformPct !== 100) {
      throw adminError("Supervisor, Doer pool, and AssignX percentages must sum to 100%.", 400);
    }
  }
  if (key === "credit_cap_pct") {
    const cap = input.value as number;
    if (!Number.isFinite(cap) || cap < 0 || cap > 100) {
      throw adminError("Credit cap must be between 0% and 100%.", 400);
    }
  }
  if (key === "referral_amounts") {
    const ref = input.value as ConfigValueMap["referral_amounts"];
    if (!Number.isFinite(ref.clientCreditInrPaise) || ref.clientCreditInrPaise < 0) {
      throw adminError("Client referral credit cannot be negative.", 400);
    }
    if (ref.doerBonusInrPaise < 100_00 || ref.doerBonusInrPaise > 200_00) {
      throw adminError("Doer referral cash bonus must stay between Rs 100 and Rs 200.", 400);
    }
  }
  if (key === "tds_settings") {
    const tds = input.value as ConfigValueMap["tds_settings"];
    if (!tds.section.trim() || !Number.isFinite(tds.ratePct) || tds.ratePct < 0 || tds.ratePct > 30 || tds.thresholdInrPaise < 0) {
      throw adminError("Invalid TDS settings: rate must be 0-30% and threshold non-negative.", 400);
    }
  }
  if (key === "reserve_settings") {
    const resCfg = input.value as ConfigValueMap["reserve_settings"];
    if (!Number.isFinite(resCfg.pct) || resCfg.pct < 0 || resCfg.pct > 50 || !Number.isFinite(resCfg.holdDays) || resCfg.holdDays < 1 || resCfg.holdDays > 365) {
      throw adminError("Invalid reserve settings: hold % must be 0-50 and hold days 1-365.", 400);
    }
  }
  if (key === "categories") {
    const cats = input.value as ConfigValueMap["categories"];
    if (!Array.isArray(cats) || cats.length === 0) {
      throw adminError("At least one category must be configured.", 400);
    }
    const seen = new Set<string>();
    for (const c of cats) {
      const slug = c.slug.trim();
      if (!slug || seen.has(slug) || !c.label.trim() || !c.expertLabel.trim()) {
        throw adminError("Every category needs a unique slug, display label, and expert label.", 400);
      }
      seen.add(slug);
    }
  }
  if (key === "rate_reference") {
    const rows = input.value as ConfigValueMap["rate_reference"];
    for (const r of rows) {
      if (!r.category.trim() || r.lowMinor < 0 || r.typicalMinor < r.lowMinor || r.highMinor < r.typicalMinor) {
        throw adminError("Rate reference bounds must satisfy 0 <= Low <= Typical <= High.", 400);
      }
    }
  }

  const beforeValue = structuredClone(current.value);
  const nextVersion = current.version + 1;
  const nowIso = new Date().toISOString();

  current.value = structuredClone(input.value);
  current.version = nextVersion;
  current.updatedById = actor.id;
  current.updatedByName = actor.fullName;
  current.updatedAt = nowIso;

  dbState.configHistory.unshift({
    id: nextId("cfgh"),
    key,
    version: nextVersion,
    beforeValue,
    afterValue: structuredClone(input.value),
    updatedById: actor.id,
    updatedByName: actor.fullName,
    updatedAt: nowIso,
    reason,
  });

  appendAudit({
    actor: { id: actor.id, name: actor.fullName, role: actor.role },
    action: "CONFIG_CHANGED",
    target: { type: "config", id: key, label: current.label },
    before: { version: input.expectedVersion, value: beforeValue },
    after: { version: nextVersion, value: input.value },
    reason,
  });

  return structuredClone(current);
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
  const fromMs = filters.from ? new Date(`${filters.from}T00:00:00.000Z`).getTime() : null;
  const toMs = filters.to ? new Date(`${filters.to}T23:59:59.999Z`).getTime() : null;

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
): { user: DirectoryUser; payoutQueuedInr: Minor | null; affectedProjects: number } {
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
        const tds = computeCumulativeTds(cleared, dp.fyPaidTotalInr, dp.fyTdsDeductedInr);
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
          proj.status = "in_progress";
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

  return { user, payoutQueuedInr, affectedProjects };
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
    hashValue: simpleHash(`${input.hashType.toUpperCase()}:${raw.toUpperCase()}`),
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

export function removeBlacklistEntry(id: string, reason: string, actorId: string): void {
  const actor = requireAdminConsoleRole(actorId);
  const cleanReason = reason.trim();
  if (cleanReason.length < 5) {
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
    reason: cleanReason,
  });
}

/* 7. Profit & Loss ------------------------------------------------------- */

function monthKeysInRange(fromIso: string, toIso: string): string[] {
  const keys = new Set<string>();
  const start = new Date(`${fromIso}T00:00:00.000Z`).getTime();
  const end = new Date(`${toIso}T23:59:59.999Z`).getTime();
  for (let ms = start; ms <= end; ms += 15 * DAY) {
    keys.add(getMonthKey(ms));
  }
  keys.add(getMonthKey(end));
  return [...keys].sort();
}

function getCategoryLabel(slug: string): string {
  const cats = dbState.configs.categories.value as ConfigValueMap["categories"];
  const match = cats.find((c) => c.slug === normalizeCategorySlug(slug));
  return match?.label ?? slug;
}

export function getPnlReport(params: {
  from: string;
  to: string;
  groupBy: PnlGroupBy;
}): PnlReport {
  const fromMs = new Date(`${params.from}T00:00:00.000Z`).getTime();
  const toMs = new Date(`${params.to}T23:59:59.999Z`).getTime();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
    throw adminError("Start date must be before or equal to end date.", 400);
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

  const months = monthKeysInRange(params.from, params.to);
  let salaries = 0;
  let otherOpex = 0;
  for (const m of months) {
    const manual = dbState.manualPnl[m];
    if (manual) {
      salaries += manual.salariesInrMinor;
      otherOpex += manual.otherOpexInrMinor;
    }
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

    return [...groups.entries()]
      .map(([key, g]) => {
        const rowGrossMargin = g.netRevenue - g.doerCost - g.supervisorShare - g.feesAndCredits;
        return {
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
    period: { from: params.from, to: params.to, key: months[0] ?? getMonthKey(Date.now()), label: `${params.from} to ${params.to}` },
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
  input: { period: string; salariesInrMinor: Minor; otherOpexInrMinor: Minor; reason: string },
  actorId: string,
) {
  const actor = requireAdminConsoleRole(actorId);
  if (!/^\d{4}-\d{2}$/.test(input.period)) {
    throw adminError("Period must be YYYY-MM.", 400);
  }
  if (input.salariesInrMinor < 0 || input.otherOpexInrMinor < 0) {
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
    reason: input.reason.trim() || "Updated monthly fixed operating costs",
  });
  return dbState.manualPnl[input.period]!;
}

export function listManualPnlEntries() {
  return Object.values(dbState.manualPnl).sort((a, b) => (a.period < b.period ? 1 : -1));
}

/* 8. Financial Exports --------------------------------------------------- */

export function escapeCsv(val: unknown): string {
  let str = String(val ?? "");
  // Prevent CSV formula injection (CWE-1236) in Excel / Google Sheets for non-numeric text cells
  if (/^[=+@\t\r]/.test(str) || (/^-/.test(str) && !/^-\d+(\.\d+)?$/.test(str))) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function startExportJob(
  params: { type: ExportType; from: string; to: string; format: ExportFormat },
  actorId: string,
): ExportJob {
  const actor = requireAdminConsoleRole(actorId);
  const fromMs = new Date(`${params.from}T00:00:00.000Z`).getTime();
  const toMs = new Date(`${params.to}T23:59:59.999Z`).getTime();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
    throw adminError("Start date must be before or equal to end date.", 400);
  }

  const inRangeProjects = dbState.projects.filter((p) => {
    if (!p.paidAt || p.paidInr <= 0) return false;
    const ms = new Date(p.paidAt).getTime();
    return ms >= fromMs && ms <= toMs;
  });

  const pnl = getPnlReport({ from: params.from, to: params.to, groupBy: "category" });
  const containsPii = params.type === "tds";

  let headers: string[] = [];
  let rows: unknown[][] = [];
  let reconciledTotalInr: Minor | null = null;

  if (params.type === "ledger") {
    headers = ["ProjectCode", "Category", "Status", "QuoteINR", "PaidINR", "RefundedINR", "DoerCostINR", "SupervisorShareINR", "GatewayFeeINR", "CreditsINR", "MarginINR", "PaidAtUTC"];
    const paidRows = inRangeProjects.filter((p) => p.paidInr > 0);
    rows = paidRows.map((p) => [
      p.code,
      p.category,
      p.status,
      ((p.quoteAmountInr ?? 0) / 100).toFixed(2),
      (p.paidInr / 100).toFixed(2),
      (p.refundedInr / 100).toFixed(2),
      (p.doerCostInr / 100).toFixed(2),
      (p.supervisorShareInr / 100).toFixed(2),
      (p.gatewayFeeInr / 100).toFixed(2),
      (p.creditsRedeemedInr / 100).toFixed(2),
      (p.marginInr / 100).toFixed(2),
      p.paidAt ?? "",
    ]);
    reconciledTotalInr = pnl.totals.netRevenue;
  } else if (params.type === "tds") {
    headers = ["DoerCode", "DoerName", "PAN_26Q", "Section", "FinancialYear", "GrossPaidINR", "TdsDeductedINR", "NetPaidINR"];
    const byDoer = new Map<string, { code: string; name: string; pan: string; fy: string; gross: Minor; tds: Minor; net: Minor }>();
    for (const po of dbState.payouts) {
      if (po.status !== "processed" || !po.processedAt) continue;
      const ms = new Date(po.processedAt).getTime();
      if (ms < fromMs || ms > toMs) continue;
      const user = dbState.users.find((u) => u.id === po.recipientId);
      const cur = byDoer.get(po.recipientId) ?? {
        code: po.recipientCode ?? po.recipientId,
        name: po.recipientName,
        pan: user?.doerProfile?.maskedPan ?? "UNVERIFIED",
        fy: po.financialYear,
        gross: 0,
        tds: 0,
        net: 0,
      };
      cur.gross += po.grossPaise;
      cur.tds += po.tdsPaise;
      cur.net += po.netPaise;
      byDoer.set(po.recipientId, cur);
    }
    rows = [...byDoer.values()].map((d) => [
      d.code,
      d.name,
      d.pan,
      "194J",
      d.fy,
      (d.gross / 100).toFixed(2),
      (d.tds / 100).toFixed(2),
      (d.net / 100).toFixed(2),
    ]);
    reconciledTotalInr = [...byDoer.values()].reduce((s, d) => s + d.gross, 0);
  } else if (params.type === "gst") {
    headers = ["InvoiceNumber", "Type", "SupplyBucket", "ProjectCode", "ClientGSTIN", "PlaceOfSupply", "TaxableINR", "CGST_INR", "SGST_INR", "IGST_INR", "TotalINR", "IssuedAtUTC"];
    const invs = dbState.invoices.filter((inv) => {
      const ms = new Date(inv.issuedAt).getTime();
      return ms >= fromMs && ms <= toMs;
    });
    rows = invs.map((inv) => [
      inv.number,
      inv.type,
      inv.isExport ? "EXPORT" : inv.clientGstin ? "B2B" : "B2C",
      inv.projectCode,
      inv.clientGstin ?? "",
      inv.placeOfSupply,
      (inv.taxableMinor / 100).toFixed(2),
      (inv.cgstMinor / 100).toFixed(2),
      (inv.sgstMinor / 100).toFixed(2),
      (inv.igstMinor / 100).toFixed(2),
      (inv.totalInrPaise / 100).toFixed(2),
      inv.issuedAt,
    ]);
    reconciledTotalInr = invs
      .filter((i) => i.type !== "CREDIT_NOTE")
      .reduce((s, i) => s + i.totalInrPaise, 0);
  } else if (params.type === "reconciliation") {
    headers = ["ProjectCode", "RazorpayPaymentRef", "GrossCapturedINR", "GatewayFeeINR", "RefundedINR", "NetSettledINR", "MatchedStatus"];
    const paid = inRangeProjects.filter((p) => p.paidInr > 0);
    rows = paid.map((p) => [
      p.code,
      `pay_demo_${p.id.slice(-4)}`,
      (p.paidInr / 100).toFixed(2),
      (p.gatewayFeeInr / 100).toFixed(2),
      (p.refundedInr / 100).toFixed(2),
      ((p.paidInr - p.gatewayFeeInr - p.refundedInr) / 100).toFixed(2),
      "MATCHED",
    ]);
    reconciledTotalInr = pnl.totals.netRevenue - pnl.totals.paymentProcessing;
  } else if (params.type === "payouts") {
    headers = ["PayoutID", "Kind", "DoerCode", "Recipient", "ProjectCode", "Status", "GrossINR", "TdsINR", "NetINR", "UTR", "ProcessedAtUTC"];
    const pos = dbState.payouts.filter((po) => {
      const ms = new Date(po.processedAt ?? po.eligibleAt).getTime();
      return ms >= fromMs && ms <= toMs;
    });
    rows = pos.map((po) => [
      po.id,
      po.kind,
      po.recipientCode ?? "",
      po.recipientName,
      po.projectCode ?? "",
      po.status,
      (po.grossPaise / 100).toFixed(2),
      (po.tdsPaise / 100).toFixed(2),
      (po.netPaise / 100).toFixed(2),
      po.utr ?? "",
      po.processedAt ?? "",
    ]);
    reconciledTotalInr = pos.filter((p) => p.status === "processed").reduce((s, p) => s + p.grossPaise, 0);
  } else if (params.type === "invoices") {
    headers = ["InvoiceNumber", "Type", "FinancialYear", "ProjectCode", "TotalINR", "IssuedAtUTC"];
    const invs = dbState.invoices.filter((inv) => {
      const ms = new Date(inv.issuedAt).getTime();
      return ms >= fromMs && ms <= toMs;
    });
    rows = invs.map((inv) => [inv.number, inv.type, inv.financialYear, inv.projectCode, (inv.totalInrPaise / 100).toFixed(2), inv.issuedAt]);
    reconciledTotalInr = invs.filter((i) => i.type !== "CREDIT_NOTE").reduce((s, i) => s + i.totalInrPaise, 0);
  } else {
    headers = ["AuditID", "TimeUTC", "ActorName", "ActorRole", "Action", "TargetType", "TargetID", "Reason", "IP"];
    const logs = dbState.auditLogs.filter((a) => {
      const ms = new Date(a.at).getTime();
      return ms >= fromMs && ms <= toMs;
    });
    rows = logs.map((a) => [a.id, a.at, a.actor.name, a.actor.role, a.action, a.target.type, a.target.id, a.reason ?? "", a.ip]);
  }

  const csvBody = [headers.map(escapeCsv).join(","), ...rows.map((r) => r.map(escapeCsv).join(","))].join("\n");
  const csvLines = `\uFEFF${csvBody}`;
  const isLarge = rows.length > 25;
  const exportId = nextId("exp");
  const ext = params.format === "xlsx" ? "xlsx" : "csv";
  const job: ExportJob = {
    exportId,
    type: params.type,
    format: params.format,
    from: params.from,
    to: params.to,
    status: isLarge ? "processing" : "ready",
    progressPct: isLarge ? 45 : 100,
    rowCount: rows.length,
    containsPii,
    reconciledTotalInr,
    filename: `assignx-${params.type}-${params.from}-to-${params.to}.${ext}`,
    downloadContent: csvLines,
    createdAt: new Date().toISOString(),
  };

  exportJobs.set(exportId, job);

  if (containsPii) {
    appendAudit({
      actor: { id: actor.id, name: actor.fullName, role: actor.role },
      action: "EXPORT_PII",
      target: { type: "export", id: exportId, label: `${params.type.toUpperCase()} (${params.from} to ${params.to})` },
      before: null,
      after: { type: params.type, format: params.format, rowCount: rows.length, containsPan: true },
      reason: "Generated 26Q TDS export containing PAN",
    });
  }

  return structuredClone(job);
}

export function pollExportJob(exportId: string): ExportJob {
  const job = exportJobs.get(exportId);
  if (!job) throw adminError("Export job not found.", 404);
  if (job.status !== "ready") {
    job.progressPct = 100;
    job.status = "ready";
  }
  return structuredClone(job);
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

  if (user.doerProfile) {
    const suffix = user.doerProfile.doerCode.replace("R-", "");
    return {
      panNumber: user.doerProfile.maskedPan ?? null,
      bankAccountOrUpi:
        user.doerProfile.payoutMethod === "bank"
          ? `329801000${suffix}`
          : `${user.fullName.split(" ")[0]?.toLowerCase()}.${suffix}@okhdfcbank`,
      ifscOrHandle: user.doerProfile.payoutMethod === "bank" ? "HDFC0001420" : "Verified VPA",
      documentsNote: "Raw PAN document deleted within 30 days of verification per DPDPA retention rule; PAN hash retained.",
    };
  }

  return {
    panNumber: null,
    bankAccountOrUpi: null,
    ifscOrHandle: null,
    documentsNote: "No encrypted payout or PAN records on file for this account.",
  };
}

/* 10. Analytics (Brand-isolated, zero PII/briefs) ------------------------- */

export function getAnalyticsReport(params: { brand: BrandKey; from: string; to: string }): AnalyticsReport {
  if (params.brand === "assignx") {
    const submitted = dbState.projects.length;
    const drafts = Math.round(submitted * 1.48);
    const quoted = dbState.projects.filter((p) => p.quoteAmountInr !== null).length;
    const paid = dbState.projects.filter((p) => p.paidInr > 0).length;
    const delivered = dbState.projects.filter((p) => p.deliveredAt !== null).length;
    const approved = dbState.projects.filter((p) => p.approvedAt !== null).length;

    const steps = [
      { step: "Drafts started", count: drafts, medianHoursToNext: 0.4 },
      { step: "Tasks submitted", count: submitted, medianHoursToNext: 0.4 },
      { step: "Quoted", count: quoted, medianHoursToNext: 2.1 },
      { step: "Paid", count: paid, medianHoursToNext: 34.5 },
      { step: "Delivered", count: delivered, medianHoursToNext: 5.8 },
      { step: "Approved", count: approved, medianHoursToNext: null },
    ];

    const funnel = steps.map((s, i) => {
      const prev = i === 0 ? s.count : steps[i - 1]!.count;
      const dropOffPct = prev > 0 ? Math.round(((prev - s.count) / prev) * 1000) / 10 : 0;
      return { ...s, dropOffPct };
    });

    return {
      brand: "assignx",
      from: params.from,
      to: params.to,
      funnel,
      cohorts: [
        { month: "2026-10", label: "Oct 2026", acquired: 18, converted: 14, conversionPct: 77.8, repeatClients: 6, retentionPct: 42.9 },
        { month: "2026-11", label: "Nov 2026", acquired: 22, converted: 18, conversionPct: 81.8, repeatClients: 9, retentionPct: 50.0 },
        { month: "2026-12", label: "Dec 2026", acquired: 20, converted: 15, conversionPct: 75.0, repeatClients: 7, retentionPct: 46.7 },
      ],
      externalDashboards: [
        {
          label: "AssignX Marketing & App Analytics",
          description: "Separate client property: heatmaps, scroll depth, and form drop-off.",
          url: "https://analytics.assignx.com",
        },
      ],
    };
  }

  // Dolancer isolated funnel
  const signups = 68;
  const profilesCompleted = 54;
  const docsSubmitted = 46;
  const verified = dbState.users.filter((u) => u.role === "DOER" && u.doerProfile?.verificationStatus === "verified").length;
  const firstOfferAccepted = 36;
  const firstApproved = 31;

  const steps = [
    { step: "Signups started", count: signups, medianHoursToNext: 0.2 },
    { step: "Profiles completed", count: profilesCompleted, medianHoursToNext: 6.5 },
    { step: "Verification submitted", count: docsSubmitted, medianHoursToNext: 14.2 },
    { step: "Verified Level 1", count: verified, medianHoursToNext: 28.0 },
    { step: "First offer accepted", count: firstOfferAccepted, medianHoursToNext: 38.4 },
    { step: "First project approved", count: firstApproved, medianHoursToNext: null },
  ];

  const funnel = steps.map((s, i) => {
    const prev = i === 0 ? s.count : steps[i - 1]!.count;
    const dropOffPct = prev > 0 ? Math.round(((prev - s.count) / prev) * 1000) / 10 : 0;
    return { ...s, dropOffPct };
  });

  return {
    brand: "dolancer",
    from: params.from,
    to: params.to,
    funnel,
    cohorts: [
      { month: "2026-10", label: "Oct 2026", acquired: 16, converted: 11, conversionPct: 68.8, repeatClients: 9, retentionPct: 81.8 },
      { month: "2026-11", label: "Nov 2026", acquired: 14, converted: 10, conversionPct: 71.4, repeatClients: 8, retentionPct: 80.0 },
      { month: "2026-12", label: "Dec 2026", acquired: 10, converted: 7, conversionPct: 70.0, repeatClients: 6, retentionPct: 85.7 },
    ],
    externalDashboards: [
      {
        label: "Dolancer Doer Funnel Analytics",
        description: "Isolated doer property: zero shared user identifiers with AssignX.",
        url: "https://analytics.dolancer.in",
      },
    ],
  };
}
