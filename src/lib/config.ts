import type {
  CategoryConfig,
  CategorySlug,
  DoerLevelRule,
  LevelDemotionRule,
  LiveAlertItem,
  ProjectStatus,
  QueueKey,
  SlaTargetConfig,
  StaffRole,
  Urgency,
  UploadLimitsConfig,
  UrgencyTierConfig,
  UserRole,
} from "@/types/domain";
import type { Currency } from "./money";
import { HOUR, MINUTE } from "./datetime";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "violet" | "primary";

export const PROJECT_STATUS_ORDER: readonly ProjectStatus[] = [
  "awaiting_quote",
  "awaiting_payment",
  "in_progress",
  "in_review",
  "delivered",
  "completed",
  "cancelled",
] as const;

export const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; tone: Tone }> = {
  awaiting_quote: { label: "Awaiting quote", tone: "warning" },
  awaiting_payment: { label: "Awaiting payment", tone: "info" },
  in_progress: { label: "In progress", tone: "primary" },
  in_review: { label: "In review", tone: "violet" },
  delivered: { label: "Delivered", tone: "info" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const URGENCY_META: Record<Urgency, { label: string; tone: Tone; rank: number }> = {
  urgent: { label: "Urgent", tone: "danger", rank: 0 },
  express: { label: "Express", tone: "warning", rank: 1 },
  standard: { label: "Standard", tone: "neutral", rank: 2 },
};

export const ROLE_META: Record<UserRole, { label: string; short: string; tone: Tone }> = {
  FOUNDER: { label: "Founder", short: "Founder", tone: "primary" },
  ADMIN: { label: "Admin", short: "Admin", tone: "violet" },
  QQD: { label: "QQD", short: "QQD", tone: "success" },
  SUPERVISOR: { label: "Supervisor", short: "Supervisor", tone: "info" },
  SUPPORT: { label: "Support", short: "Support", tone: "warning" },
  DOER: { label: "Doer", short: "Doer", tone: "neutral" },
  CLIENT: { label: "Client", short: "Client", tone: "neutral" },
};

export const STAFF_ROLES: readonly StaffRole[] = ["FOUNDER", "ADMIN", "QQD", "SUPERVISOR", "SUPPORT"] as const;

/** Queues whose SLA is the project's own deadline rather than a configured target. */
export const DEADLINE_QUEUES: ReadonlySet<QueueKey> = new Set<QueueKey>(["active"]);

export const QUEUE_META: Record<QueueKey, { label: string; defaultTargetMinutes: number; defaultEscalateTo: string }> = {
  quote: { label: "Quote queue", defaultTargetMinutes: 30, defaultEscalateTo: "QQD lead (45 min)" },
  assignment: { label: "Supervisor assignment", defaultTargetMinutes: 15, defaultEscalateTo: "QQD lead (30 min)" },
  sourcing: { label: "Doer sourcing", defaultTargetMinutes: 120, defaultEscalateTo: "Open pool, then supervisor" },
  // PRD 5.2: the active queue's SLA is the project deadline, not a fixed number of minutes.
  active: { label: "Active work", defaultTargetMinutes: 0, defaultEscalateTo: "Support on flag" },
  qc: { label: "Quality check", defaultTargetMinutes: 240, defaultEscalateTo: "QQD (8 h)" },
  disbursement: { label: "Disbursement", defaultTargetMinutes: 1440, defaultEscalateTo: "QQD lead (24 h)" },
  held_messages: { label: "Held messages", defaultTargetMinutes: 15, defaultEscalateTo: "QQD / Support (30 min alert)" },
  support: { label: "Support tickets", defaultTargetMinutes: 120, defaultEscalateTo: "QQD on breach" },
};

export const DEFAULT_REVENUE_SPLIT = {
  supervisorPct: 33,
  doerPct: 33,
  platformPct: 34,
} as const;

/** FND-006 `tds`: 194J, 10% once cumulative FY payments pass Rs 50,000 (PM decision). */
export const DEFAULT_TDS_CONFIG = {
  section: "194J",
  ratePct: 10,
  annualThresholdInrMinor: 50_000_00,
} as const;

/** FND-006 `reserve`. */
export const DEFAULT_RESERVE_CONFIG = {
  pct: 10,
  holdDays: 90,
} as const;

/** FND-006 `doerReferral.bonusInrMinor`: Rs 100 to Rs 200, default Rs 100. */
export const DOER_REFERRAL_BONUS_MIN_INR_MINOR = 100_00;
export const DOER_REFERRAL_BONUS_MAX_INR_MINOR = 200_00;
export const DEFAULT_DOER_REFERRAL_BONUS_INR_MINOR = 100_00;

/** FND-006 `credits.referralAmountInrMinor`. The PRD gives no default; this is a demo value. */
export const DEMO_CLIENT_REFERRAL_CREDIT_INR_MINOR = 500_00;

/** FND-006 `credits.capPct`. */
export const DEFAULT_CREDIT_CAP_PCT = 30;

/** FND-006 `levels`. */
export const DEFAULT_DOER_LEVELS: DoerLevelRule[] = [
  { level: 1, minProjects: 0, minRating: null, cutPct: 35 },
  { level: 2, minProjects: 10, minRating: 4.0, cutPct: 45 },
  { level: 3, minProjects: 30, minRating: 4.0, cutPct: 55 },
];

/** FND-006 level demotion rule. */
export const DEFAULT_LEVEL_DEMOTION: LevelDemotionRule = { avgBelow: 3.5, window: 10 };

/** FND-006 single-number keys. */
export const DEFAULT_DOER_CONCURRENCY_CAP = 3;
export const DEFAULT_OFFER_EXPIRY_MINUTES = 120;
export const DEFAULT_FREE_REVISIONS = 3;
export const DEFAULT_MAX_FLAGS = 3;

/** FND-006 `uploads`: PRD 8.3, max 8 files, 25 MB each, 100 MB total. */
export const DEFAULT_UPLOAD_LIMITS: UploadLimitsConfig = {
  maxFiles: 8,
  maxFileBytes: 26_214_400,
  maxTotalBytes: 104_857_600,
  // The PRD does not list file types. Demo list only; the backend seeds the real one.
  mimeAllowlist: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "image/png",
    "image/jpeg",
    "application/zip",
    "text/plain",
  ],
};

/** FND-006 `currencies`. Quotes are INR only for now (PM decision); the list stays configurable. */
export const DEFAULT_ENABLED_CURRENCIES: Currency[] = ["INR"];

export const DEFAULT_URGENCY_TIERS: UrgencyTierConfig[] = [
  { tier: "standard", label: "Standard", clientDescription: "Our usual pace", guidance: "Base internal rate reference" },
  { tier: "express", label: "Express", clientDescription: "Prioritised, faster turnaround", guidance: "Apply coordinator uplift (+15% to +25%)" },
  { tier: "urgent", label: "Urgent", clientDescription: "Top of the queue, fastest possible", guidance: "Apply priority uplift (+35% to +50%)" },
];

export const DEFAULT_SLA_TARGETS: SlaTargetConfig[] = [
  { queue: "quote", label: "QQD quote queue", targetMinutes: 30, escalateAfterMinutes: 45, escalateTo: "QQD lead" },
  { queue: "assignment", label: "QQD assignment queue", targetMinutes: 15, escalateAfterMinutes: 30, escalateTo: "QQD lead" },
  { queue: "sourcing", label: "Supervisor sourcing queue", targetMinutes: 120, escalateAfterMinutes: 120, escalateTo: "Open pool, then supervisor executes" },
  { queue: "qc", label: "Supervisor QC queue", targetMinutes: 240, escalateAfterMinutes: 480, escalateTo: "QQD lead" },
  { queue: "disbursement", label: "QQD disbursement queue", targetMinutes: 1440, escalateAfterMinutes: 1440, escalateTo: "QQD lead" },
  { queue: "held_messages", label: "Held message moderation", targetMinutes: 15, escalateAfterMinutes: 30, escalateTo: "QQD on-duty" },
  { queue: "support", label: "Support high priority", targetMinutes: 120, escalateAfterMinutes: 1440, escalateTo: "QQD lead" },
];

export const DEFAULT_CATEGORIES: CategoryConfig[] = [
  {
    slug: "writing-content",
    label: "Writing & Content",
    shortLabel: "Writing",
    expertLabel: "Writing Expert",
    covers: "Articles, blog posts, copywriting, scripts, ghostwriting, proofreading, editing, technical writing, product descriptions",
    active: true,
    questions: [
      { key: "writing_kind", label: "What kind of writing", type: "select", required: true, options: ["Blog or article", "Website copy", "Ad or sales copy", "Script", "Ghostwriting", "Product descriptions", "Technical documentation", "Editing or proofreading", "Other"] },
      { key: "word_count", label: "Approximate word count", type: "number", required: false },
      { key: "audience", label: "Who is the audience", type: "text", required: true },
      { key: "tone", label: "Tone", type: "select", required: true, options: ["Formal", "Conversational", "Technical", "Persuasive", "Playful", "Not sure"] },
      { key: "brand_voice", label: "Do you have a brand voice guide", type: "yes_no_upload", required: false },
      { key: "seo_targets", label: "Keywords or SEO targets", type: "text", required: false },
      { key: "output_format", label: "Do you need this in a specific format", type: "select", required: false, options: ["Google Doc", "Word", "Markdown", "Direct to CMS", "Not fussed"] },
    ],
  },
  {
    slug: "design",
    label: "Design",
    shortLabel: "Design",
    expertLabel: "Design Expert",
    covers: "Logos, brand identity, graphics, UI and UX design, print, packaging, presentations, illustration",
    active: true,
    questions: [
      { key: "design_kind", label: "What are we designing", type: "select", required: true, options: ["Logo", "Full brand identity", "Social media graphics", "Website or app UI", "Print material", "Packaging", "Presentation", "Illustration", "Other"] },
      { key: "deliverable_count", label: "How many deliverables", type: "number", required: true },
      { key: "dimensions", label: "Dimensions or format needed", type: "text", required: false },
      { key: "brand_assets", label: "Do you have brand assets", type: "select", required: true, options: ["Full brand guide", "Logo only", "Colours only", "Nothing yet"] },
      { key: "style_refs", label: "Any styles or references you like", type: "text", required: false },
      { key: "editable_sources", label: "Do you need editable source files", type: "yes_no", required: true, options: ["Yes", "No", "Not sure"] },
      { key: "output_formats", label: "Output formats required", type: "multi_select", required: false, options: ["PNG", "JPG", "SVG", "PDF", "Figma", "AI", "PSD", "Not sure"] },
    ],
  },
  {
    slug: "creative-media",
    label: "Creative & Media",
    shortLabel: "Media",
    expertLabel: "Media Expert",
    covers: "Video editing, motion graphics, audio production, podcast editing, photo retouching, social media assets",
    active: true,
    questions: [
      { key: "media_kind", label: "What kind of media work", type: "select", required: true, options: ["Video editing", "Motion graphics", "Audio or podcast editing", "Photo retouching", "Social media video", "Subtitles", "Other"] },
      { key: "raw_footage", label: "Do you have the raw footage or audio", type: "yes_no_upload", required: true },
      { key: "final_length", label: "Approximate final length", type: "text", required: false },
      { key: "aspect_ratio", label: "Aspect ratio or platform", type: "multi_select", required: false, options: ["16:9", "9:16", "1:1", "YouTube", "Instagram", "TikTok", "LinkedIn", "Other"] },
      { key: "stock_sourcing", label: "Do you need music or stock footage sourced", type: "yes_no", required: true, options: ["Yes", "No", "Not sure"] },
      { key: "reference_videos", label: "Any reference videos", type: "text", required: false },
    ],
  },
  {
    slug: "it-software",
    label: "IT & Software",
    shortLabel: "Software",
    expertLabel: "Development Expert",
    covers: "Web development, mobile apps, scripts, APIs, integrations, bug fixing, QA, DevOps, database work",
    active: true,
    questions: [
      { key: "software_kind", label: "What kind of work", type: "select", required: true, options: ["New website", "New app", "New feature", "Bug fix", "Integration", "Script or automation", "Database work", "QA and testing", "Other"] },
      { key: "existing_codebase", label: "Is there an existing codebase", type: "yes_no", required: true, options: ["Yes", "No"] },
      { key: "tech_stack", label: "Tech stack if known", type: "text", required: false },
      { key: "repo_link", label: "Repository or documentation link", type: "url", required: false },
      { key: "system_access", label: "Will access to your systems be required", type: "yes_no", required: true, options: ["Yes", "No", "Not sure"] },
      { key: "deployment", label: "Where should this be deployed", type: "text", required: false },
    ],
  },
  {
    slug: "ai-agents-automations",
    label: "AI Agents & Automations",
    shortLabel: "AI & Auto",
    expertLabel: "Automation Expert",
    covers: "Chatbots, custom agents, workflow automation, integrations, AI content pipelines, prompt systems, data processing",
    active: true,
    questions: [
      { key: "automation_goal", label: "What do you want automated or built", type: "textarea", required: true },
      { key: "connected_tools", label: "What tools does this need to connect to", type: "text", required: false },
      { key: "api_access", label: "Do you have accounts and API access for those tools", type: "yes_no", required: true, options: ["Yes", "No", "Not sure"] },
      { key: "run_frequency", label: "Roughly how often will this run", type: "select", required: false, options: ["Continuously", "Daily", "Weekly", "On demand", "Not sure"] },
      { key: "maintainer", label: "Who will use or maintain it", type: "select", required: false, options: ["Just me", "My team", "Our customers", "Not sure"] },
      { key: "handover_docs", label: "Do you need documentation or handover training", type: "yes_no", required: false, options: ["Yes", "No"] },
    ],
  },
  {
    slug: "marketing",
    label: "Marketing",
    shortLabel: "Marketing",
    expertLabel: "Marketing Expert",
    covers: "SEO, paid advertising, social media management, email marketing, content strategy, brand strategy, influencer marketing",
    active: true,
    questions: [
      { key: "marketing_scope", label: "What do you need help with", type: "multi_select", required: true, options: ["SEO", "Paid advertising", "Social media", "Email marketing", "Content strategy", "Brand strategy", "Influencer marketing", "Other"] },
      { key: "marketing_goal", label: "What is the goal", type: "select", required: true, options: ["More traffic", "More leads", "More sales", "Brand awareness", "Launch a product", "Other"] },
      { key: "brand_url", label: "Website or brand link", type: "url", required: false },
      { key: "target_audience", label: "Who are you trying to reach", type: "text", required: true },
      { key: "engagement_type", label: "Is this a one-off or ongoing", type: "select", required: true, options: ["One-off", "Ongoing", "Not sure"] },
      { key: "existing_analytics", label: "Do you have existing analytics or ad accounts", type: "yes_no", required: false, options: ["Yes", "No"] },
      { key: "competitors", label: "Any competitors we should look at", type: "text", required: false },
    ],
  },
  {
    slug: "research-business",
    label: "Research & Business",
    shortLabel: "Research",
    expertLabel: "Research Expert",
    covers: "Market research, competitor analysis, business plans, financial models, data analysis, reports, pitch decks",
    active: true,
    questions: [
      { key: "research_kind", label: "What kind of work", type: "select", required: true, options: ["Market research", "Competitor analysis", "Business plan", "Financial model", "Data analysis", "Pitch deck", "Report", "Other"] },
      { key: "decision_context", label: "What decision will this inform", type: "text", required: true },
      { key: "industry", label: "Industry or market", type: "text", required: true },
      { key: "geo_scope", label: "Geographic scope", type: "text", required: false },
      { key: "output_format", label: "Output format", type: "select", required: true, options: ["Report", "Presentation", "Spreadsheet", "Written summary", "Other"] },
      { key: "existing_data", label: "Do you have existing data to work from", type: "yes_no_upload", required: false },
    ],
  },
  {
    slug: "something-else",
    label: "Something Else",
    shortLabel: "Other",
    expertLabel: "Expert",
    covers: "Catch-all. Free description plus attachments. Coordinator categorises internally.",
    active: true,
    questions: [
      { key: "tell_us_everything", label: "Tell us everything", type: "textarea", required: true, helpText: "The more detail you give, the more accurate your quote will be (min 50 characters)." },
      { key: "supporting_files", label: "Files that help explain it", type: "upload", required: false },
    ],
  },
];

/**
 * Category names the other surfaces and the backend use today, lowercased, mapped to AdminX slugs.
 * Covers backend enum codes (CONTENT_WRITING), Supervisor/AssignX short slugs (writing, it, ai),
 * and AdminX's own slugs.
 */
const CATEGORY_ALIASES: Record<string, CategorySlug> = {
  "writing-content": "writing-content",
  writing_content: "writing-content",
  content_writing: "writing-content",
  writing: "writing-content",
  design: "design",
  ui_ux_design: "design",
  graphic_design: "design",
  "creative-media": "creative-media",
  creative_media: "creative-media",
  creative: "creative-media",
  video_editing: "creative-media",
  "it-software": "it-software",
  it_software: "it-software",
  it: "it-software",
  website_development: "it-software",
  mobile_app_development: "it-software",
  "ai-agents-automations": "ai-agents-automations",
  ai_automation: "ai-agents-automations",
  ai: "ai-agents-automations",
  marketing: "marketing",
  digital_marketing: "marketing",
  "research-business": "research-business",
  research_business: "research-business",
  research: "research-business",
  "something-else": "something-else",
  something_else: "something-else",
  other: "something-else",
};

/** Maps any known category spelling to an AdminX slug. Unknown values pass through so they stay visible. */
export function normalizeCategorySlug(raw: unknown): CategorySlug {
  if (typeof raw !== "string" || !raw.trim()) return "something-else";
  const trimmed = raw.trim();
  return CATEGORY_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

const STATUS_ALIASES: Record<string, ProjectStatus> = {
  awaiting_quote: "awaiting_quote",
  under_review: "awaiting_quote",
  awaiting_payment: "awaiting_payment",
  in_progress: "in_progress",
  revision_requested: "in_progress",
  in_review: "in_review",
  delivered: "delivered",
  completed: "completed",
  cancelled: "cancelled",
  canceled: "cancelled",
};

/**
 * Maps backend status spellings (any case, known aliases) to the seven PRD statuses.
 * An unknown status is returned lowercased as-is, never guessed: the ledger must show
 * data it doesn't understand rather than file it under the wrong status.
 */
export function normalizeProjectStatus(raw: unknown): ProjectStatus {
  if (typeof raw !== "string" || !raw.trim()) return "unknown" as ProjectStatus;
  const lower = raw.trim().toLowerCase();
  return STATUS_ALIASES[lower] ?? (lower as ProjectStatus);
}

export function isKnownProjectStatus(status: string): status is ProjectStatus {
  return Object.prototype.hasOwnProperty.call(PROJECT_STATUS_META, status);
}

/** Readable label for a value AdminX has no label for, e.g. "on_hold" -> "On hold". */
/** PRD 21.5 alert types in plain words. */
export const ALERT_TITLE: Record<LiveAlertItem["type"], string> = {
  identity_exposure: "Client or doer identity exposed",
  screening_unavailable: "Message screening down for over 60 seconds",
  webhook_failure_rate: "Payment webhook failures above 1% in 15 minutes",
  internal_field_leak: "Internal-only field sent to a client or doer",
  quote_sla_breach: "Quote queue past its 30 minute target",
  held_queue_age: "Held messages waiting over 30 minutes",
  disbursement_age: "Payouts waiting over 24 hours",
  endpoint_error_rate: "Server error rate above 2%",
  progress_stale_48h: "Active project with no update for 48 hours",
  file_scan_backlog: "File scan backlog above 50",
  stalled_no_queue: "Project in no queue",
};

/** PRD 21.5 severity for each alert type. */
export const ALERT_SEVERITY: Record<LiveAlertItem["type"], LiveAlertItem["severity"]> = {
  identity_exposure: "critical",
  screening_unavailable: "critical",
  webhook_failure_rate: "critical",
  internal_field_leak: "critical",
  quote_sla_breach: "critical",
  held_queue_age: "high",
  disbursement_age: "high",
  endpoint_error_rate: "high",
  progress_stale_48h: "high",
  file_scan_backlog: "medium",
  stalled_no_queue: "critical",
};

export function humanizeCode(raw: string): string {
  const spaced = raw.replace(/[_-]+/g, " ").trim().toLowerCase();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "Unknown";
}

export const SLA_WINDOWS_MS: Record<QueueKey, { target: number; escalate: number }> = {
  quote: { target: 30 * MINUTE, escalate: 45 * MINUTE },
  assignment: { target: 15 * MINUTE, escalate: 30 * MINUTE },
  sourcing: { target: 2 * HOUR, escalate: 4 * HOUR },
  active: { target: 48 * HOUR, escalate: 72 * HOUR },
  qc: { target: 4 * HOUR, escalate: 8 * HOUR },
  disbursement: { target: 24 * HOUR, escalate: 36 * HOUR },
  held_messages: { target: 15 * MINUTE, escalate: 30 * MINUTE },
  support: { target: 2 * HOUR, escalate: 24 * HOUR },
};
