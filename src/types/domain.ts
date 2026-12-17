import type { Currency, Minor } from "@/lib/money";

/* Roles & Users ---------------------------------------------------------- */

export type UserRole =
  | "CLIENT"
  | "DOER"
  | "SUPERVISOR"
  | "QQD"
  | "SUPPORT"
  | "ADMIN"
  | "FOUNDER";

export type StaffRole = "FOUNDER" | "ADMIN" | "QQD" | "SUPERVISOR" | "SUPPORT";
export type AdminConsoleRole = "FOUNDER" | "ADMIN";
export type UserStatus = "active" | "suspended" | "removed";

export type ClientSegment = "individual" | "business" | "agency" | "other";
export type ExperienceTier = "new" | "intermediate" | "experienced" | "expert";
export type VerificationStatus = "unverified" | "submitted" | "verified" | "rejected";
export type AvailabilityStatus = "available" | "busy" | "away";
export type DoerLevel = 1 | 2 | 3;

export interface AdminOperator {
  id: string;
  email: string;
  phoneE164: string;
  fullName: string;
  role: AdminConsoleRole;
  status: UserStatus;
  twoFactorEnabled: boolean;
  joinedAt: string;
  lastActiveAt: string;
}

export interface DirectoryUser {
  id: string;
  role: UserRole;
  email: string;
  phoneE164: string;
  fullName: string;
  dateOfBirth: string | null;
  status: UserStatus;
  createdAt: string;
  lastActiveAt: string;
  projectsCount: number;
  totalMoneyInr: Minor;
  flagsCount: number;
  ticketsCount: number;
  clientProfile?: {
    segment: ClientSegment;
    businessName: string | null;
    gstin: string | null;
    currency: Currency;
    acquisitionSource: string;
    creditBalanceInr: Minor;
    referralCode: string;
  };
  doerProfile?: {
    doerCode: string;
    fields: CategorySlug[];
    level: DoerLevel;
    projectsCompleted: number;
    averageRating: number | null;
    verificationStatus: VerificationStatus;
    availability: AvailabilityStatus;
    activeProjectCount: number;
    balanceAvailableInr: Minor;
    balancePendingInr: Minor;
    fyPaidTotalInr: Minor;
    fyTdsDeductedInr: Minor;
    payoutMethod: "bank" | "upi" | null;
    maskedPan: string | null;
    maskedBankOrUpi: string | null;
    panHash: string | null;
    phoneHash: string;
    bankHash: string | null;
  };
  staffProfile?: {
    categories: CategorySlug[];
    activeProjectsCount: number;
    averageRating: number | null;
    twoFactorEnabled: boolean;
    revokedReason?: string | null;
  };
}

export interface PersonPiiReveal {
  panNumber: string | null;
  bankAccountOrUpi: string | null;
  ifscOrHandle: string | null;
  documentsNote: string | null;
}

export interface PersonDetail {
  user: DirectoryUser;
  projects: ProjectLedgerRow[];
  flags: FlagRecord[];
  tickets: TicketRecord[];
  payouts: PayoutRecord[];
  bans: BanHistoryEntry[];
  auditExcerpts: AuditLogEntry[];
}

export interface BanHistoryEntry {
  id: string;
  userId: string;
  action: "suspend" | "remove" | "reinstate";
  reason: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  payoutQueuedInr: Minor | null;
  createdAt: string;
}

export interface BlacklistEntry {
  id: string;
  hashType: "pan" | "phone" | "bank";
  maskedIdentifier: string;
  hashValue: string;
  reason: string;
  addedById: string;
  addedByName: string;
  addedByRole: UserRole;
  createdAt: string;
  linkedUserId: string | null;
}

/* Categories & Config ---------------------------------------------------- */

export type CategorySlug =
  | "writing-content"
  | "design"
  | "creative-media"
  | "it-software"
  | "ai-agents-automations"
  | "marketing"
  | "research-business"
  | "something-else"
  | (string & {});

export type QuestionFieldType = "select" | "multi_select" | "text" | "textarea" | "number" | "url" | "yes_no" | "yes_no_upload" | "upload";

export interface QuestionDefinition {
  key: string;
  label: string;
  type: QuestionFieldType;
  required: boolean;
  options?: string[];
  helpText?: string;
}

export interface CategoryConfig {
  slug: CategorySlug;
  label: string;
  shortLabel: string;
  expertLabel: string;
  covers: string;
  active: boolean;
  questions: QuestionDefinition[];
}

export type ScopeBand = "small" | "medium" | "large" | "complex";

export interface RateReferenceRow {
  id: string;
  category: CategorySlug;
  scopeBand: ScopeBand;
  currency: Currency;
  lowMinor: Minor;
  typicalMinor: Minor;
  highMinor: Minor;
}

export interface DoerLevelRule {
  level: DoerLevel;
  minProjects: number;
  minRating: number | null;
  /** PRD 2.4 doer cut. Kept read-only while the PM's 33 / 33 / 34 split is in force. */
  cutPct: number;
}

export interface LevelDemotionRule {
  /** Demote when the average rating over the window drops below this. */
  avgBelow: number;
  /** Number of most recent rated projects in the window. */
  window: number;
}

export interface RevenueSplitConfig {
  supervisorPct: number;
  doerPct: number;
  platformPct: number;
}

export type Urgency = "standard" | "express" | "urgent";

export interface UrgencyTierConfig {
  tier: Urgency;
  label: string;
  clientDescription: string;
  guidance: string;
}

export type QueueKey =
  | "quote"
  | "assignment"
  | "sourcing"
  | "active"
  | "qc"
  | "disbursement"
  | "held_messages"
  | "support";

export interface SlaTargetConfig {
  queue: QueueKey;
  label: string;
  targetMinutes: number;
  escalateAfterMinutes: number;
  escalateTo: string;
}

/** FND-006 `tds`. */
export interface TdsConfig {
  section: string;
  ratePct: number;
  annualThresholdInrMinor: Minor;
}

/** FND-006 `reserve`. */
export interface ReserveConfig {
  pct: number;
  holdDays: number;
}

/** FND-006 `uploads`. */
export interface UploadLimitsConfig {
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  mimeAllowlist: string[];
}

/**
 * Config keys. Names follow FND-006 exactly. `revenueSplit`, `urgency` and `levels.demotion`
 * are not in FND-006 yet and are listed in docs/BACKEND-ASKS.md as proposed additions.
 */
export type ConfigKey =
  | "revenueSplit"
  | "rateReference"
  | "levels"
  | "levels.demotion"
  | "categories"
  | "credits.capPct"
  | "credits.referralAmountInrMinor"
  | "doerReferral.bonusInrMinor"
  | "urgency"
  | "sla"
  | "tds"
  | "reserve"
  | "doer.concurrencyCap"
  | "offer.expiryMinutes"
  | "revisions.free"
  | "flags.max"
  | "uploads"
  | "currencies";

export interface ConfigValueMap {
  revenueSplit: RevenueSplitConfig;
  rateReference: RateReferenceRow[];
  levels: DoerLevelRule[];
  "levels.demotion": LevelDemotionRule;
  categories: CategoryConfig[];
  "credits.capPct": number;
  "credits.referralAmountInrMinor": Minor;
  "doerReferral.bonusInrMinor": Minor;
  urgency: UrgencyTierConfig[];
  sla: SlaTargetConfig[];
  tds: TdsConfig;
  reserve: ReserveConfig;
  "doer.concurrencyCap": number;
  "offer.expiryMinutes": number;
  "revisions.free": number;
  "flags.max": number;
  uploads: UploadLimitsConfig;
  currencies: Currency[];
}

/** AX-006 `GET /admin/config` item: `{ key, value, version, updatedBy, updatedAt }`. */
export interface ConfigEntry<K extends ConfigKey = ConfigKey> {
  key: K;
  value: ConfigValueMap[K];
  version: number;
  /** AX-006 does not say whether this is a user id or a display name; shown as given. */
  updatedBy: string | null;
  updatedAt: string | null;
}

/** AX-006 `GET /admin/config/:key/history` item. The ticket gives no shape; this is AdminX's proposal. */
export interface ConfigHistoryEntry {
  id: string;
  key: ConfigKey;
  version: number;
  beforeValue: unknown;
  afterValue: unknown;
  updatedBy: string | null;
  updatedAt: string;
  reason?: string | null;
}

/* Projects & Ledger ------------------------------------------------------ */

export type ProjectStatus =
  | "awaiting_quote"
  | "awaiting_payment"
  | "in_progress"
  | "in_review"
  | "delivered"
  | "completed"
  | "cancelled";

export type CancellationReason = "client_cancelled" | "quote_expired" | "support_cancelled" | "refunded";

export interface ProjectEventRecord {
  id: string;
  type: string;
  title: string;
  detail: string;
  actorName: string;
  actorRole: UserRole | "SYSTEM";
  at: string;
}

export interface QuoteHistoryRecord {
  id: string;
  version: number;
  amountMinor: Minor;
  currency: Currency;
  amountInrPaise: Minor;
  deliveryDurationHours: number;
  note: string | null;
  setByName: string;
  setAt: string;
}

export interface LedgerTransactionRecord {
  id: string;
  type:
    | "CLIENT_PAYMENT"
    | "GATEWAY_FEE"
    | "CREDIT_REDEMPTION"
    | "REFUND"
    | "CHARGEBACK"
    | "CHARGEBACK_FEE"
    | "DOER_PAYOUT"
    | "SUPERVISOR_SHARE"
    | "TDS_WITHHELD"
    | "RESERVE_HOLD"
    | "RESERVE_RELEASE"
    | "REFERRAL_BONUS";
  direction: "IN" | "OUT" | "NONE";
  amountMinor: Minor;
  currency: Currency;
  inrEquivalentPaise: Minor;
  fxRate: number;
  providerRef: string | null;
  actorName: string;
  memo: string;
  createdAt: string;
}

export interface ProjectDoerAllocation {
  id: string;
  projectId: string;
  doerId: string;
  doerCode: string;
  doerName: string;
  levelAtOffer: DoerLevel;
  discipline: CategorySlug;
  payoutAmountInr: Minor;
  tdsAmountInr: Minor;
  netPayoutInr: Minor;
  status: "offered" | "accepted" | "declined" | "expired" | "removed" | "completed";
  payoutStatus: "pending" | "released" | "paid" | "withheld" | "failed";
  liabilityDecision: "not_at_fault" | "partial" | "at_fault" | null;
}

export interface PayoutRecord {
  id: string;
  kind: "PROJECT" | "REFERRAL_BONUS" | "BALANCE_SETTLEMENT" | "SUPERVISOR_SHARE";
  recipientId: string;
  recipientCode: string | null;
  recipientName: string;
  projectId: string | null;
  projectCode: string | null;
  status: "awaiting_execution" | "processing" | "processed" | "failed" | "withheld";
  grossPaise: Minor;
  tdsPaise: Minor;
  netPaise: Minor;
  financialYear: string;
  utr: string | null;
  executedByName: string | null;
  eligibleAt: string;
  processedAt: string | null;
}

export interface RefundRecord {
  id: string;
  projectId: string;
  kind: "FULL" | "PARTIAL";
  status: "recommended" | "processing" | "processed" | "rejected" | "failed";
  currency: Currency;
  amountMinor: Minor;
  inrEquivalentPaise: Minor;
  gatewayFeeRetainedInr: Minor;
  creditsReturnedInr: Minor;
  reason: string;
  recommendedByName: string;
  decidedByName: string | null;
  processedAt: string | null;
}

export interface ReserveRecord {
  id: string;
  projectId: string;
  amountInr: Minor;
  status: "HELD" | "RELEASED" | "CONSUMED";
  heldAt: string;
  releaseAt: string;
  releasedAt: string | null;
}

export interface InvoiceRecord {
  id: string;
  number: string;
  type: "TAX_INVOICE" | "EXPORT_INVOICE" | "CREDIT_NOTE";
  financialYear: string;
  projectId: string;
  projectCode: string;
  currency: Currency;
  taxableMinor: Minor;
  cgstMinor: Minor;
  sgstMinor: Minor;
  igstMinor: Minor;
  totalMinor: Minor;
  totalInrPaise: Minor;
  clientGstin: string | null;
  placeOfSupply: string;
  isExport: boolean;
  issuedAt: string;
}

export interface FlagRecord {
  id: string;
  projectId: string;
  projectCode: string;
  reason: "delay" | "quality" | "communication" | "scope_mismatch" | "other";
  detail: string;
  raisedAt: string;
  resolvedAt: string | null;
}

export interface TicketRecord {
  id: string;
  reference: string;
  projectId: string | null;
  projectCode: string | null;
  userId: string;
  userName: string;
  category: string;
  priority: "low" | "normal" | "high" | "critical";
  status: "new" | "in_progress" | "awaiting_requester" | "awaiting_internal" | "resolved" | "closed";
  ownerName: string;
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RatingRecord {
  id: string;
  projectId: string;
  raterRole: "CLIENT" | "SUPERVISOR";
  subjectType: "SUPERVISOR" | "DOER";
  subjectName: string;
  stars: number;
  comment: string | null;
  createdAt: string;
}

export interface ProjectLedgerRow {
  id: string;
  code: string;
  title: string;
  category: CategorySlug;
  status: ProjectStatus;
  urgency: Urgency;
  clientId: string;
  clientName: string;
  clientSegment: ClientSegment;
  acquisitionSource: string;
  supervisorId: string | null;
  supervisorName: string | null;
  qqdId: string | null;
  qqdName: string | null;
  quoteCurrency: Currency;
  quoteAmountMinor: Minor | null;
  quoteAmountInr: Minor | null;
  paidInr: Minor;
  refundedInr: Minor;
  creditsRedeemedInr: Minor;
  gatewayFeeInr: Minor;
  chargebackInr: Minor;
  doerCostInr: Minor;
  supervisorShareInr: Minor;
  marginInr: Minor;
  currentQueue: QueueKey | null;
  queueEnteredAt: string | null;
  progressUpdatedAt: string | null;
  deadlineUtc: string | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  deliveredAt: string | null;
  approvedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: CancellationReason | null;
  stalled: boolean;
}

export interface ProjectLedgerDetail {
  project: ProjectLedgerRow;
  events: ProjectEventRecord[];
  quotes: QuoteHistoryRecord[];
  doers: ProjectDoerAllocation[];
  transactions: LedgerTransactionRecord[];
  payouts: PayoutRecord[];
  refunds: RefundRecord[];
  reserve: ReserveRecord | null;
  invoices: InvoiceRecord[];
  flags: FlagRecord[];
  tickets: TicketRecord[];
  ratings: RatingRecord[];
  audit: AuditLogEntry[];
}

/* Overview --------------------------------------------------------------- */

export interface QueueHealthRow {
  queue: QueueKey;
  label: string;
  count: number;
  breached: number;
  oldestAgeMinutes: number;
  slaTargetMinutes: number;
}

export interface SlaBreachItem {
  id: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  queue: QueueKey;
  overByMinutes: number;
  breachedAt: string;
  escalatedTo: string;
}

export interface LiveAlertItem {
  id: string;
  severity: "critical" | "high" | "medium";
  type:
    | "identity_exposure"
    | "webhook_failure_rate"
    | "held_queue_age"
    | "disbursement_age"
    | "progress_stale_48h"
    | "file_scan_backlog"
    | "stalled_no_queue"
    | "quote_sla_breach"
    | "screening_unavailable"
    | "internal_field_leak"
    | "endpoint_error_rate";
  title: string;
  detail: string;
  since: string;
  projectId?: string;
  projectCode?: string;
}

export interface OverviewSnapshot {
  projectsByStatus: Record<ProjectStatus, number>;
  queues: QueueHealthRow[];
  slaBreaches: SlaBreachItem[];
  stalledProjects: ProjectLedgerRow[];
  revenue: {
    todayInrMinor: Minor;
    monthInrMinor: Minor;
    capturedCountToday: number;
    capturedCountMonth: number;
  };
  alerts: LiveAlertItem[];
  totalProjects: number;
  activeProjects: number;
}

/* Profit & Loss ---------------------------------------------------------- */

export type PnlPreset = "month" | "quarter" | "lastQuarter" | "fy" | "custom";
export type PnlGroupBy = "category" | "supervisor" | "currency" | "urgency" | "doerLevel" | "acquisitionSource";

export interface PnlTotals {
  grossRevenue: Minor;
  refunds: Minor;
  netRevenue: Minor;
  doerCost: Minor;
  supervisorShare: Minor;
  paymentProcessing: Minor;
  chargebacks: Minor;
  creditsRedeemed: Minor;
  grossMargin: Minor;
  salaries: Minor;
  otherOpex: Minor;
  netMargin: Minor;
}

export interface PnlBreakdownRow {
  key: string;
  label: string;
  projects: number;
  grossRevenue: Minor;
  doerCost: Minor;
  supervisorShare: Minor;
  grossMargin: Minor;
  marginPct: number;
  /** Supervisor view only (PRD 12.2 delivery performance). Not in AX-002 yet; asked. */
  onTimePct?: number | null;
  avgRating?: number | null;
}

export interface PnlMonthlyTrendPoint {
  month: string;
  label: string;
  netRevenue: Minor;
  grossMargin: Minor;
  netMargin: Minor;
}

export interface PnlReport {
  period: { from: string; to: string; key: string; label: string };
  currenciesPresent: Currency[];
  totals: PnlTotals;
  breakdown: PnlBreakdownRow[];
  monthlyTrend: PnlMonthlyTrendPoint[];
  categoryMarginSeries: PnlBreakdownRow[];
}

/* Audit Log (Read-only, append-only) ------------------------------------ */

export type AuditAction =
  | "QUOTE_SET"
  | "PAYMENT_CAPTURED"
  | "REFUND_EXECUTED"
  | "PAYOUT_EXECUTED"
  | "RESERVE_HELD"
  | "RESERVE_RELEASED"
  | "ROLE_APPOINTED"
  | "ROLE_REVOKED"
  | "USER_SUSPENDED"
  | "USER_REMOVED"
  | "USER_REINSTATED"
  | "BLACKLIST_ADDED"
  | "BLACKLIST_REMOVED"
  | "MESSAGE_MODERATED"
  | "CONFIG_CHANGED"
  | "PNL_MANUAL_COST_UPDATED"
  | "PII_VIEWED"
  | "EXPORT_CREATED"
  | "EXPORT_PII"
  | "CREDITS_REDEEMED"
  | "CHARGEBACK_RECORDED";

export type AuditTargetType = "project" | "user" | "config" | "blacklist" | "pnl" | "export" | "message";

export interface AuditLogEntry {
  id: string;
  at: string;
  actor: {
    id: string;
    name: string;
    /** "SYSTEM" for webhook and scheduler rows (payment capture, reserve hold). */
    role: UserRole | "SYSTEM";
  };
  action: AuditAction;
  target: {
    type: AuditTargetType;
    id: string;
    label?: string;
  };
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason?: string | null;
  ip: string;
}

/* Exports & Analytics ---------------------------------------------------- */

export type ExportType = "ledger" | "tds" | "gst" | "reconciliation" | "payouts" | "invoices" | "audit";
export type ExportFormat = "csv" | "xlsx";

/**
 * AX-008 `GET /admin/exports/:type` answers with the file itself, or `202 { exportId }` for a
 * large range. AdminX turns both into this.
 */
export type ExportStartResult =
  | { kind: "file"; blob: Blob; filename: string }
  | { kind: "job"; exportId: string };

/** AX-008 `GET /admin/exports/jobs/:exportId`: `{ status, url, expiresAt }`. */
export interface ExportJobStatus {
  status: string;
  url: string | null;
  expiresAt: string | null;
}

export type BrandKey = "assignx" | "dolancer";

export interface FunnelStep {
  step: string;
  count: number;
  dropOffPct: number;
  medianHoursToNext: number | null;
}

export interface MonthlyCohortRow {
  month: string;
  label: string;
  acquired: number;
  converted: number;
  conversionPct: number;
  repeatClients: number;
  retentionPct: number;
}

export interface AcquisitionSourceRow {
  source: string;
  clients: number;
  converted: number;
  conversionPct: number;
}

export interface AnalyticsReport {
  brand: BrandKey;
  from: string;
  to: string;
  funnel: FunnelStep[];
  /** AX-010 puts retention at GET /admin/analytics/retention; null when that call is not available. */
  cohorts: MonthlyCohortRow[] | null;
  /** Acquisition by source (AssignX only). Empty when the backend doesn't send it. */
  bySource: AcquisitionSourceRow[];
  externalDashboards: {
    label: string;
    description: string;
    url: string;
  }[];
}
