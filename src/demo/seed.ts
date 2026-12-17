import type {
  AuditLogEntry,
  BanHistoryEntry,
  BlacklistEntry,
  CategorySlug,
  ClientSegment,
  ConfigEntry,
  ConfigHistoryEntry,
  ConfigKey,
  ConfigValueMap,
  DirectoryUser,
  DoerLevel,
  FlagRecord,
  InvoiceRecord,
  LedgerTransactionRecord,
  LiveAlertItem,
  PayoutRecord,
  ProjectDoerAllocation,
  ProjectEventRecord,
  ProjectLedgerRow,
  ProjectStatus,
  QueueKey,
  QuoteHistoryRecord,
  RatingRecord,
  RefundRecord,
  ReserveRecord,
  TicketRecord,
  Urgency,
} from "@/types/domain";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CREDIT_CAP_PCT,
  DEFAULT_DOER_CONCURRENCY_CAP,
  DEFAULT_DOER_LEVELS,
  DEFAULT_DOER_REFERRAL_BONUS_INR_MINOR,
  DEFAULT_ENABLED_CURRENCIES,
  DEFAULT_FREE_REVISIONS,
  DEFAULT_LEVEL_DEMOTION,
  DEFAULT_MAX_FLAGS,
  DEFAULT_OFFER_EXPIRY_MINUTES,
  DEFAULT_RESERVE_CONFIG,
  DEFAULT_REVENUE_SPLIT,
  DEFAULT_SLA_TARGETS,
  DEFAULT_TDS_CONFIG,
  DEFAULT_UPLOAD_LIMITS,
  DEFAULT_URGENCY_TIERS,
  DEMO_CLIENT_REFERRAL_CREDIT_INR_MINOR,
} from "@/lib/config";
import { DAY, HOUR, MINUTE, getFinancialYear, getMonthKey } from "@/lib/datetime";
import { computeCumulativeTds, computeReserveHold, revenueSplit } from "@/lib/margin";
import { percentOf, type Minor } from "@/lib/money";

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simpleHash(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}a4f9b2c1`;
}

export interface ManualPnlEntry {
  period: string; // YYYY-MM
  salariesInrMinor: Minor;
  otherOpexInrMinor: Minor;
  updatedByName: string;
  updatedAt: string;
}

export interface DemoPiiRecord {
  pan: string;
  account: string;
  ifscOrHandle: string;
}

export interface DemoDatabaseSnapshot {
  piiVault: Record<string, DemoPiiRecord>;
  users: DirectoryUser[];
  projects: ProjectLedgerRow[];
  eventsByProject: Record<string, ProjectEventRecord[]>;
  quotesByProject: Record<string, QuoteHistoryRecord[]>;
  doersByProject: Record<string, ProjectDoerAllocation[]>;
  txByProject: Record<string, LedgerTransactionRecord[]>;
  payouts: PayoutRecord[];
  refunds: RefundRecord[];
  reserves: ReserveRecord[];
  invoices: InvoiceRecord[];
  flags: FlagRecord[];
  tickets: TicketRecord[];
  ratings: RatingRecord[];
  auditLogs: AuditLogEntry[];
  configs: Record<ConfigKey, ConfigEntry>;
  configHistory: ConfigHistoryEntry[];
  blacklist: BlacklistEntry[];
  banHistory: BanHistoryEntry[];
  manualPnl: Record<string, ManualPnlEntry>;
  liveAlerts: LiveAlertItem[];
  heldMessagesCount: number;
  heldMessagesOldestAgeMinutes: number;
  supportQueueCount: number;
  supportBreachedCount: number;
  supportOldestAgeMinutes: number;
}

const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Reyansh", "Sai", "Ishaan", "Kabir", "Rohan",
  "Ananya", "Diya", "Sana", "Meera", "Priya", "Nisha", "Kavita", "Rhea", "Tanvi", "Zoya",
  "Vikram", "Kunal", "Siddharth", "Harsh", "Devika", "Ishita", "Farhan", "Neha", "Rahul", "Pooja",
  "Nikhil", "Shruti", "Pranav", "Aisha", "Lena", "Marcus", "Daniel", "Sophie", "Oliver", "Grace",
];

const LAST_NAMES = [
  "Sharma", "Verma", "Iyer", "Nair", "Krishnan", "Malhotra", "Kulkarni", "Joshi", "Mehta", "Rao",
  "Menon", "Pillai", "Sheikh", "Desai", "Kapoor", "Bhatt", "Khan", "Agarwal", "Bose", "Patel",
  "Gupta", "Singhania", "Choudhary", "Bansal", "Hoffmann", "Bell", "Okafor", "Laurent", "Grant", "Kim",
];

const PROJECT_TITLES: Record<CategorySlug, string[]> = {
  "writing-content": [
    "B2B SaaS onboarding email sequence",
    "Technical whitepaper on cloud compliance",
    "Product launch landing copy refresh",
    "Long-form SEO pillar guides (4 articles)",
    "Executive ghostwritten LinkedIn series",
  ],
  design: [
    "Series A pitch deck redesign (24 slides)",
    "Brand identity kit and logo guidelines",
    "B2B analytics web app UI screens",
    "Retail packaging dielines and labels",
    "Product launch social creative pack",
  ],
  "creative-media": [
    "60-second SaaS explainer motion reel",
    "Weekly founder podcast audio edit",
    "D2C skincare ad variations (6 cuts)",
    "Product demo walkthrough with captions",
    "Ecommerce catalog photo retouching",
  ],
  "it-software": [
    "Next.js marketing site performance fixes",
    "PostgreSQL query optimization and indexing",
    "Multi-tenant webhook ingestion service",
    "React inventory dashboard bug fixes",
    "REST API integration for ERP sync",
  ],
  "ai-agents-automations": [
    "WhatsApp lead triage workflow in n8n",
    "Automated invoice extraction pipeline",
    "Support ticket routing agent with Slack",
    "CRM enrichment and deduplication flow",
    "Weekly KPI digest automation script",
  ],
  marketing: [
    "Technical SEO audit and schema plan",
    "LinkedIn ABM campaign setup and copy",
    "Lifecycle retention email automation",
    "Search keyword gap and ad group build",
    "Go-to-market launch media plan",
  ],
  "research-business": [
    "India fintech competitor pricing matrix",
    "3-year SaaS unit economics financial model",
    "European logistics market entry brief",
    "Consumer survey synthesis and deck",
    "M&A target landscape research dossier",
  ],
  "something-else": [
    "Custom Notion operations workspace build",
    "Vendor procurement RFP comparison matrix",
    "Data cleanup across 12 CSV exports",
    "Investor data room file structuring",
    "Internal SOP handbook formatting",
  ],
};

const ACQUISITION_SOURCES = ["Google", "LinkedIn", "Instagram", "WhatsApp", "Referral", "YouTube"];
const CATEGORIES: CategorySlug[] = [
  "writing-content",
  "design",
  "creative-media",
  "it-software",
  "ai-agents-automations",
  "marketing",
  "research-business",
  "something-else",
];

export function createInitialSeed(nowMs = Date.now()): DemoDatabaseSnapshot {
  const rand = mulberry32(20261215);
  const iso = (ms: number) => new Date(ms).toISOString();
  const ago = (ms: number) => iso(nowMs - ms);

  /* 1. Staff Users (1 Founder, 1 Admin, 2 QQD, 6 Supervisors, 2 Support) */
  const staffUsers: DirectoryUser[] = [
    {
      id: "u-founder-1",
      role: "FOUNDER",
      email: "founder@assignexperts.in",
      phoneE164: "+919810000001",
      fullName: "Vikramaditya Singh",
      dateOfBirth: "1989-06-14",
      status: "active",
      createdAt: ago(480 * DAY),
      lastActiveAt: ago(3 * MINUTE),
      projectsCount: 0,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 0,
      staffProfile: { categories: [], activeProjectsCount: 0, averageRating: null, twoFactorEnabled: true },
    },
    {
      id: "u-admin-1",
      role: "ADMIN",
      email: "admin@assignexperts.in",
      phoneE164: "+919810000002",
      fullName: "Nandini Kulkarni",
      dateOfBirth: "1991-09-22",
      status: "active",
      createdAt: ago(380 * DAY),
      lastActiveAt: ago(18 * MINUTE),
      projectsCount: 0,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 0,
      staffProfile: { categories: [], activeProjectsCount: 0, averageRating: null, twoFactorEnabled: true },
    },
    {
      id: "u-qqd-1",
      role: "QQD",
      email: "meera.k@assignx.internal",
      phoneE164: "+919810000011",
      fullName: "Meera Krishnan",
      dateOfBirth: "1992-03-11",
      status: "active",
      createdAt: ago(400 * DAY),
      lastActiveAt: ago(5 * MINUTE),
      projectsCount: 92,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 0,
      staffProfile: { categories: [], activeProjectsCount: 0, averageRating: null, twoFactorEnabled: true },
    },
    {
      id: "u-qqd-2",
      role: "QQD",
      email: "arjun.r@assignx.internal",
      phoneE164: "+919810000012",
      fullName: "Arjun Rao",
      dateOfBirth: "1993-11-05",
      status: "active",
      createdAt: ago(220 * DAY),
      lastActiveAt: ago(12 * MINUTE),
      projectsCount: 74,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 0,
      staffProfile: { categories: [], activeProjectsCount: 0, averageRating: null, twoFactorEnabled: true },
    },
    ...[
      { id: "u-sup-1", name: "Kabir Malhotra", email: "kabir.m@assignx.internal", phone: "+919810000021", cats: ["design", "creative-media", "marketing"] as CategorySlug[], rating: 4.85, days: 340 },
      { id: "u-sup-2", name: "Ananya Iyer", email: "ananya.i@assignx.internal", phone: "+919810000022", cats: ["it-software", "ai-agents-automations"] as CategorySlug[], rating: 4.78, days: 300 },
      { id: "u-sup-3", name: "Rohan Verma", email: "rohan.v@assignx.internal", phone: "+919810000023", cats: ["writing-content", "research-business"] as CategorySlug[], rating: 4.65, days: 260 },
      { id: "u-sup-4", name: "Sana Qureshi", email: "sana.q@assignx.internal", phone: "+919810000024", cats: ["marketing", "writing-content"] as CategorySlug[], rating: 4.91, days: 190 },
      { id: "u-sup-5", name: "Farhan Siddiqui", email: "farhan.s@assignx.internal", phone: "+919810000025", cats: ["design", "it-software"] as CategorySlug[], rating: 4.54, days: 140 },
      { id: "u-sup-6", name: "Neha Joshi", email: "neha.j@assignx.internal", phone: "+919810000026", cats: ["research-business", "something-else"] as CategorySlug[], rating: 4.72, days: 95 },
    ].map((s) => ({
      id: s.id,
      role: "SUPERVISOR" as const,
      email: s.email,
      phoneE164: s.phone,
      fullName: s.name,
      dateOfBirth: "1994-04-18",
      status: "active" as const,
      createdAt: ago(s.days * DAY),
      lastActiveAt: ago(Math.floor(rand() * 45) * MINUTE),
      projectsCount: 0,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 0,
      staffProfile: {
        categories: s.cats,
        activeProjectsCount: 0,
        averageRating: s.rating,
        twoFactorEnabled: true,
      },
    })),
    {
      id: "u-supp-1",
      role: "SUPPORT",
      email: "devika.n@assignx.internal",
      phoneE164: "+919810000031",
      fullName: "Devika Nair",
      dateOfBirth: "1995-08-09",
      status: "active",
      createdAt: ago(240 * DAY),
      lastActiveAt: ago(9 * MINUTE),
      projectsCount: 0,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 19,
      staffProfile: { categories: [], activeProjectsCount: 0, averageRating: null, twoFactorEnabled: true },
    },
    {
      id: "u-supp-2",
      role: "SUPPORT",
      email: "ishita.b@assignx.internal",
      phoneE164: "+919810000032",
      fullName: "Ishita Bose",
      dateOfBirth: "1996-12-03",
      status: "active",
      createdAt: ago(110 * DAY),
      lastActiveAt: ago(27 * MINUTE),
      projectsCount: 0,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 14,
      staffProfile: { categories: [], activeProjectsCount: 0, averageRating: null, twoFactorEnabled: true },
    },
  ];

  const supervisors = staffUsers.filter((u) => u.role === "SUPERVISOR");
  const qqds = staffUsers.filter((u) => u.role === "QQD");

  /* 2. 40 Doers across Levels 1-3 */
  // Demo stand-in for the backend's encrypted PII store. Never part of a list or detail response:
  // only the audited unmask call and the TDS export read it.
  const piiVault: Record<string, DemoPiiRecord> = {};

  const doerUsers: DirectoryUser[] = Array.from({ length: 40 }, (_, i) => {
    const idx = i + 1;
    const code = `R-${1000 + idx}`;
    const fname = FIRST_NAMES[i % FIRST_NAMES.length]!;
    const lname = LAST_NAMES[(i * 3 + 5) % LAST_NAMES.length]!;
    const primaryCat = CATEGORIES[i % CATEGORIES.length]!;
    const secondaryCat = CATEGORIES[(i + 3) % CATEGORIES.length]!;
    const level: DoerLevel = i % 5 === 0 ? 3 : i % 2 === 0 ? 2 : 1;
    const completed = level === 3 ? 32 + (i % 18) : level === 2 ? 12 + (i % 12) : 2 + (i % 6);
    const rating = Number((4.0 + ((i * 7) % 10) * 0.09).toFixed(2));
    const phone = `+9198200${String(10000 + idx)}`;
    const email = `${fname.toLowerCase()}.${lname.toLowerCase()}.${idx}@dolancer-expert.in`;
    const isBank = i % 3 !== 0;
    const balanceAvailableInr = (i % 6 === 0 ? 4800_00 : i % 4 === 0 ? 2450_00 : 1200_00) + (i % 3) * 350_00;
    const balancePendingInr = i % 5 === 0 ? 3200_00 : 0;
    const status = i === 38 ? "suspended" : i === 39 ? "removed" : "active";
    const panSuffix = String(1000 + i).slice(-4);
    const rawPan = `ABCDE${panSuffix}F`;
    const maskedPan = `XXXXX${panSuffix}X`;
    const rawAccount = isBank ? `3298010000${String(4100 + i)}` : `${fname.toLowerCase()}.${idx}@okhdfcbank`;
    const maskedBankOrUpi = isBank ? `XXXX${String(4100 + i)}` : `${fname.toLowerCase()}***@okhdfc`;
    piiVault[`u-doer-${idx}`] = {
      pan: rawPan,
      account: rawAccount,
      ifscOrHandle: isBank ? "HDFC0001420" : "UPI",
    };

    return {
      id: `u-doer-${idx}`,
      role: "DOER",
      email,
      phoneE164: phone,
      fullName: `${fname} ${lname}`,
      dateOfBirth: `${1988 + (i % 11)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
      status,
      createdAt: ago((45 + i * 7) * DAY),
      lastActiveAt: ago(((i * 23) % 720) * MINUTE),
      projectsCount: completed,
      totalMoneyInr: 0,
      flagsCount: i % 11 === 0 ? 1 : 0,
      ticketsCount: i % 15 === 0 ? 1 : 0,
      doerProfile: {
        doerCode: code,
        fields: primaryCat === secondaryCat ? [primaryCat] : [primaryCat, secondaryCat],
        level,
        projectsCompleted: completed,
        averageRating: rating,
        verificationStatus: i === 37 ? "submitted" : "verified",
        availability: status !== "active" ? "away" : i % 4 === 0 ? "busy" : "available",
        activeProjectCount: 0,
        balanceAvailableInr: status === "removed" ? 0 : balanceAvailableInr,
        balancePendingInr: status === "removed" ? 0 : balancePendingInr,
        fyPaidTotalInr: 0,
        fyTdsDeductedInr: 0,
        payoutMethod: isBank ? "bank" : "upi",
        maskedPan,
        maskedBankOrUpi,
        panHash: simpleHash(`PAN:${rawPan}`),
        phoneHash: simpleHash(`PHONE:${phone}`),
        bankHash: simpleHash(`BANK:${rawAccount}`),
      },
    };
  });

  /* 3. 60 Clients */
  const clientUsers: DirectoryUser[] = Array.from({ length: 60 }, (_, i) => {
    const idx = i + 1;
    const fname = FIRST_NAMES[(i + 11) % FIRST_NAMES.length]!;
    const lname = LAST_NAMES[(i * 5 + 2) % LAST_NAMES.length]!;
    const seg: ClientSegment = i % 3 === 0 ? "business" : i % 5 === 0 ? "agency" : "individual";
    const source = ACQUISITION_SOURCES[i % ACQUISITION_SOURCES.length]!;
    const phone = `+9198300${String(10000 + idx)}`;
    const email = `${fname.toLowerCase()}.${lname.toLowerCase()}.c${idx}@clientmail.com`;
    const status = i === 58 ? "suspended" : "active";

    return {
      id: `u-client-${idx}`,
      role: "CLIENT",
      email,
      phoneE164: phone,
      fullName: `${fname} ${lname}`,
      dateOfBirth: `${1984 + (i % 16)}-${String(((i + 3) % 12) + 1).padStart(2, "0")}-${String(((i + 7) % 27) + 1).padStart(2, "0")}`,
      status,
      createdAt: ago((15 + i * 5) * DAY),
      lastActiveAt: ago(((i * 41) % 2400) * MINUTE),
      projectsCount: 0,
      totalMoneyInr: 0,
      flagsCount: 0,
      ticketsCount: 0,
      clientProfile: {
        segment: seg,
        businessName: seg === "business" ? `${lname} Solutions Pvt Ltd` : seg === "agency" ? `${fname} Digital Studio` : null,
        gstin: seg === "business" ? `03AABCU${String(1000 + i)}R1Z5` : null,
        currency: "INR",
        acquisitionSource: source,
        creditBalanceInr: i % 4 === 0 ? 1500_00 : i % 7 === 0 ? 500_00 : 0,
        referralCode: `${fname.slice(0, 4).toUpperCase()}-${100 + idx}`,
      },
    };
  });

  /* 4. 200 Projects across 3 months + 7 statuses + 8 categories */
  const projects: ProjectLedgerRow[] = [];
  const eventsByProject: Record<string, ProjectEventRecord[]> = {};
  const quotesByProject: Record<string, QuoteHistoryRecord[]> = {};
  const doersByProject: Record<string, ProjectDoerAllocation[]> = {};
  const txByProject: Record<string, LedgerTransactionRecord[]> = {};
  const payouts: PayoutRecord[] = [];
  const refunds: RefundRecord[] = [];
  const reserves: ReserveRecord[] = [];
  const invoices: InvoiceRecord[] = [];
  const flags: FlagRecord[] = [];
  const tickets: TicketRecord[] = [];
  const ratings: RatingRecord[] = [];
  const auditLogs: AuditLogEntry[] = [];

  const doerFyGross = new Map<string, Minor>();
  const doerFyTds = new Map<string, Minor>();
  let invoiceSeq = 1;
  let creditNoteSeq = 1;

  // Deterministic status distribution totaling 200:
  // 10 awaiting_quote, 14 awaiting_payment, 32 in_progress, 10 in_review, 16 delivered, 104 completed, 14 cancelled
  const statusPool: ProjectStatus[] = [
    ...Array<ProjectStatus>(10).fill("awaiting_quote"),
    ...Array<ProjectStatus>(14).fill("awaiting_payment"),
    ...Array<ProjectStatus>(32).fill("in_progress"),
    ...Array<ProjectStatus>(10).fill("in_review"),
    ...Array<ProjectStatus>(16).fill("delivered"),
    ...Array<ProjectStatus>(104).fill("completed"),
    ...Array<ProjectStatus>(14).fill("cancelled"),
  ];

  const activeDoers = doerUsers.filter((d) => d.status === "active" && d.doerProfile?.verificationStatus === "verified");

  for (let i = 0; i < 200; i++) {
    const seq = i + 1;
    const projectId = `proj-${String(seq).padStart(4, "0")}`;
    const code = `AX-${String(100 + seq).padStart(6, "0")}`;
    const status = statusPool[i]!;
    const category = CATEGORIES[i % CATEGORIES.length]!;
    const titles = PROJECT_TITLES[category] ?? PROJECT_TITLES["something-else"]!;
    const title = titles[i % titles.length]!;
    const urgency: Urgency = i % 9 === 0 ? "urgent" : i % 4 === 0 ? "express" : "standard";

    const client = clientUsers[i % clientUsers.length]!;
    const qqd = qqds[i % qqds.length]!;
    const hasSupervisor = status !== "awaiting_quote" && status !== "awaiting_payment" && !(status === "in_progress" && i >= 24 && i < 29);
    const supervisor = hasSupervisor ? supervisors[i % supervisors.length]! : null;

    // Spread completed/cancelled across 90 days; active/live queues near recent hours/minutes so SLAs trigger realistically
    const ageDays = status === "completed" || status === "cancelled" ? Math.floor((i * 89) / 200) : Math.floor(rand() * 14);
    const createdAtMs =
      status === "completed" && i === 100 // Ensure several captures landed TODAY for "Revenue today"
        ? nowMs - 4 * HOUR
        : status === "completed" && i >= 96 && i <= 99
          ? nowMs - (2 + (i - 96)) * HOUR
          : nowMs - ageDays * DAY - Math.floor(rand() * 10 * HOUR);

    const quoteRupees =
      seq === 101
        ? 30000 // Golden path clean example: Rs 30,000 -> 9,900 sup / 9,900 doer / 10,200 platform
        : 3500 + ((i * 1750) % 24500);
    const quoteAmountInr = quoteRupees * 100;
    const split = revenueSplit(quoteAmountInr);

    const isQuoted = status !== "awaiting_quote" && !(status === "cancelled" && i % 4 === 0);
    const isPaid =
      status === "in_progress" ||
      status === "in_review" ||
      status === "delivered" ||
      status === "completed" ||
      (status === "cancelled" && i % 2 === 0);

    const creditsApplied = isPaid && i % 6 === 0 ? Math.min(percentOf(quoteAmountInr, 30), 1500_00) : 0;
    const paidInr = isPaid ? quoteAmountInr : 0;
    const gatewayFeeInr = isPaid ? percentOf(quoteAmountInr - creditsApplied, 2) : 0;

    // Specific queue & SLA states for active non-terminal items
    let currentQueue: QueueKey | null = null;
    let queueEnteredAtMs: number | null = null;
    let progressUpdatedAtMs: number | null = null;
    let stalled = false;

    const paidAtMs = isPaid ? createdAtMs + 2 * HOUR : null;
    const deliveredAtMs =
      status === "delivered" || status === "completed" ? (paidAtMs ?? createdAtMs) + 36 * HOUR : null;
    const approvedAtMs = status === "completed" ? (deliveredAtMs ?? createdAtMs) + 6 * HOUR : null;
    const cancelledAtMs = status === "cancelled" ? createdAtMs + 12 * HOUR : null;

    if (status === "awaiting_quote") {
      currentQueue = "quote";
      // Breached SLA cases (> 30m / > 45m)
      queueEnteredAtMs = i % 3 === 0 ? nowMs - (48 + i * 3) * MINUTE : nowMs - (12 + i * 2) * MINUTE;
    } else if (status === "awaiting_payment") {
      currentQueue = null; // waiting on client
    } else if (status === "in_progress") {
      if (!supervisor) {
        currentQueue = "assignment";
        queueEnteredAtMs = i % 2 === 0 ? nowMs - 34 * MINUTE : nowMs - 9 * MINUTE;
      } else if (i >= 29 && i < 36) {
        currentQueue = "sourcing";
        queueEnteredAtMs = i % 2 === 0 ? nowMs - 145 * MINUTE : nowMs - 45 * MINUTE;
      } else if (i === 54 || i === 55) {
        // Explicit stalled projects in NO queue -> surfaced on Overview
        currentQueue = null;
        stalled = true;
      } else {
        currentQueue = "active";
        queueEnteredAtMs = paidAtMs ?? nowMs - 12 * HOUR;
        progressUpdatedAtMs = i % 5 === 0 ? nowMs - 53 * HOUR : nowMs - 6 * HOUR;
      }
    } else if (status === "in_review") {
      currentQueue = "qc";
      queueEnteredAtMs = i % 3 === 0 ? nowMs - 5.5 * HOUR : nowMs - 90 * MINUTE;
    } else if (status === "delivered") {
      currentQueue = null; // waiting on client approval
    } else if (status === "completed" && i >= 176 && i <= 185) {
      // Completed projects still awaiting QQD disbursement (some > 24h breached)
      currentQueue = "disbursement";
      queueEnteredAtMs = i % 2 === 0 ? nowMs - 29 * HOUR : nowMs - 6 * HOUR;
    }

    // OPS-001: the deadline is paid_at plus the quoted delivery duration.
    const deliveryDurationHours = urgency === "urgent" ? 24 : urgency === "express" ? 48 : 96;
    const deadlineMs = paidAtMs !== null ? paidAtMs + deliveryDurationHours * HOUR : null;

    const doerAllocations: ProjectDoerAllocation[] = [];
    const projTransactions: LedgerTransactionRecord[] = [];
    const projEvents: ProjectEventRecord[] = [];
    const projQuotes: QuoteHistoryRecord[] = [];

    projEvents.push({
      id: `ev-${seq}-1`,
      type: "TASK_SUBMITTED",
      title: "Task submitted",
      detail: `Client ${client.fullName} submitted brief in ${category}.`,
      actorName: client.fullName,
      actorRole: "CLIENT",
      at: iso(createdAtMs),
    });

    if (isQuoted) {
      const qAt = iso(createdAtMs + 22 * MINUTE);
      projQuotes.push({
        id: `q-${seq}-1`,
        version: 1,
        amountMinor: quoteAmountInr,
        currency: "INR",
        amountInrPaise: quoteAmountInr,
        deliveryDurationHours,
        note: "Fixed scope quote with full QC review.",
        setByName: qqd.fullName,
        setAt: qAt,
      });
      projEvents.push({
        id: `ev-${seq}-2`,
        type: "QUOTE_SET",
        title: "Quote sent",
        detail: `Quote set at ${quoteRupees} INR by ${qqd.fullName}.`,
        actorName: qqd.fullName,
        actorRole: "QQD",
        at: qAt,
      });
    }

    let refundedInr = 0;
    let chargebackInr = 0;
    let doerCostInr = 0;
    let supervisorShareInr = 0;

    if (isPaid && paidAtMs) {
      client.projectsCount += 1;
      client.totalMoneyInr += quoteAmountInr;

      projEvents.push({
        id: `ev-${seq}-3`,
        type: "PAYMENT_CAPTURED",
        title: "Payment captured",
        detail: `Razorpay webhook verified payment for ${code}.`,
        actorName: "Razorpay Webhook",
        actorRole: "SYSTEM",
        at: iso(paidAtMs),
      });

      const invNum = `AX/${getFinancialYear(paidAtMs).slice(2)}/${String(invoiceSeq++).padStart(6, "0")}`;
      const taxable = Math.round((quoteAmountInr * 100) / 118);
      const gstTotal = quoteAmountInr - taxable;
      invoices.push({
        id: `inv-${seq}`,
        number: invNum,
        type: "TAX_INVOICE",
        financialYear: getFinancialYear(paidAtMs),
        projectId,
        projectCode: code,
        currency: "INR",
        taxableMinor: taxable,
        cgstMinor: Math.floor(gstTotal / 2),
        sgstMinor: gstTotal - Math.floor(gstTotal / 2),
        igstMinor: 0,
        totalMinor: quoteAmountInr,
        totalInrPaise: quoteAmountInr,
        clientGstin: client.clientProfile?.gstin ?? null,
        placeOfSupply: "03-PB",
        isExport: false,
        issuedAt: iso(paidAtMs),
      });

      projTransactions.push({
        id: `tx-${seq}-pay`,
        type: "CLIENT_PAYMENT",
        direction: "IN",
        amountMinor: quoteAmountInr - creditsApplied,
        currency: "INR",
        inrEquivalentPaise: quoteAmountInr - creditsApplied,
        fxRate: 1,
        providerRef: `pay_demo_${seq}`,
        actorName: client.fullName,
        memo: `Client payment captured (${invNum})`,
        createdAt: iso(paidAtMs),
      });

      if (creditsApplied > 0) {
        projTransactions.push({
          id: `tx-${seq}-cred`,
          type: "CREDIT_REDEMPTION",
          direction: "NONE",
          amountMinor: creditsApplied,
          currency: "INR",
          inrEquivalentPaise: creditsApplied,
          fxRate: 1,
          providerRef: null,
          actorName: client.fullName,
          memo: "Referral credits applied (within 30% cap)",
          createdAt: iso(paidAtMs),
        });
      }

      projTransactions.push({
        id: `tx-${seq}-fee`,
        type: "GATEWAY_FEE",
        direction: "OUT",
        amountMinor: gatewayFeeInr,
        currency: "INR",
        inrEquivalentPaise: gatewayFeeInr,
        fxRate: 1,
        providerRef: `fee_rzp_${seq}`,
        actorName: "Razorpay",
        memo: "Razorpay payment gateway fee",
        createdAt: iso(paidAtMs + 5 * MINUTE),
      });

      if (supervisor) {
        supervisor.projectsCount += 1;
        if (status === "in_progress" || status === "in_review") {
          supervisor.staffProfile!.activeProjectsCount += 1;
        }
        projEvents.push({
          id: `ev-${seq}-4`,
          type: "SUPERVISOR_ASSIGNED",
          title: "Supervisor assigned",
          detail: `Assigned to ${supervisor.fullName}.`,
          actorName: qqd.fullName,
          actorRole: "QQD",
          at: iso(paidAtMs + 10 * MINUTE),
        });
      }

      // Doer assignment if past sourcing
      const hasDoer =
        (status === "in_progress" && currentQueue === "active") ||
        status === "in_review" ||
        status === "delivered" ||
        status === "completed";

      if (hasDoer) {
        const isMultiDoer = seq % 14 === 0;
        const primaryDoer = activeDoers[i % activeDoers.length]!;
        const secondaryDoer = isMultiDoer ? activeDoers[(i + 7) % activeDoers.length]! : null;
        const allocatedDoers = secondaryDoer ? [primaryDoer, secondaryDoer] : [primaryDoer];
        const firstShare = secondaryDoer ? percentOf(split.doerPool, 60) : split.doerPool;
        const secondShare = secondaryDoer ? split.doerPool - firstShare : 0;

        allocatedDoers.forEach((dUser, dIdx) => {
          const gross = dIdx === 0 ? firstShare : secondShare;
          const isCompletedPayout = status === "completed" && currentQueue !== "disbursement";
          const beforeGross = doerFyGross.get(dUser.id) ?? 0;
          const beforeTds = doerFyTds.get(dUser.id) ?? 0;
          const tdsRes = computeCumulativeTds(gross, beforeGross, beforeTds);

          if (isCompletedPayout) {
            doerFyGross.set(dUser.id, beforeGross + gross);
            doerFyTds.set(dUser.id, beforeTds + tdsRes.tdsPaise);
            dUser.doerProfile!.fyPaidTotalInr = beforeGross + gross;
            dUser.doerProfile!.fyTdsDeductedInr = beforeTds + tdsRes.tdsPaise;
            dUser.totalMoneyInr += gross;
          } else if (status === "in_progress" || status === "in_review") {
            dUser.doerProfile!.activeProjectCount += 1;
          }

          const pdId = `pd-${seq}-${dIdx + 1}`;
          doerAllocations.push({
            id: pdId,
            projectId,
            doerId: dUser.id,
            doerCode: dUser.doerProfile!.doerCode,
            doerName: dUser.fullName,
            levelAtOffer: dUser.doerProfile!.level,
            discipline: category,
            payoutAmountInr: gross,
            tdsAmountInr: isCompletedPayout ? tdsRes.tdsPaise : 0,
            netPayoutInr: isCompletedPayout ? tdsRes.netPaise : gross,
            status: status === "completed" ? "completed" : "accepted",
            payoutStatus: isCompletedPayout ? "paid" : status === "completed" ? "released" : "pending",
            liabilityDecision: "not_at_fault",
          });

          if (status === "completed") {
            const pAt = (approvedAtMs ?? paidAtMs + 40 * HOUR) + 3 * HOUR;
            const payoutStatus = currentQueue === "disbursement" ? "awaiting_execution" : "processed";
            payouts.push({
              id: `pout-${seq}-${dIdx + 1}`,
              kind: "PROJECT",
              recipientId: dUser.id,
              recipientCode: dUser.doerProfile!.doerCode,
              recipientName: dUser.fullName,
              projectId,
              projectCode: code,
              status: payoutStatus,
              grossPaise: gross,
              tdsPaise: tdsRes.tdsPaise,
              netPaise: tdsRes.netPaise,
              financialYear: getFinancialYear(pAt),
              utr: payoutStatus === "processed" ? `UTR${20260000 + seq * 10 + dIdx}` : null,
              executedByName: payoutStatus === "processed" ? qqd.fullName : null,
              eligibleAt: iso(approvedAtMs ?? pAt),
              processedAt: payoutStatus === "processed" ? iso(pAt) : null,
            });
            if (payoutStatus === "processed") {
              doerCostInr += gross;
              projTransactions.push({
                id: `tx-${seq}-pout-${dIdx + 1}`,
                type: "DOER_PAYOUT",
                direction: "OUT",
                amountMinor: gross,
                currency: "INR",
                inrEquivalentPaise: gross,
                fxRate: 1,
                providerRef: `pout_rzpx_${seq}_${dIdx + 1}`,
                actorName: qqd.fullName,
                memo: `Doer payout (${dUser.doerProfile!.doerCode})${tdsRes.tdsPaise > 0 ? `, TDS 194J deducted` : ""}`,
                createdAt: iso(pAt),
              });
              if (tdsRes.tdsPaise > 0) {
                projTransactions.push({
                  id: `tx-${seq}-tds-${dIdx + 1}`,
                  type: "TDS_WITHHELD",
                  direction: "NONE",
                  amountMinor: tdsRes.tdsPaise,
                  currency: "INR",
                  inrEquivalentPaise: tdsRes.tdsPaise,
                  fxRate: 1,
                  providerRef: null,
                  actorName: "System",
                  memo: "Section 194J 10% TDS withheld",
                  createdAt: iso(pAt),
                });
              }
            }
          }
        });
      }

      if (status === "completed" && approvedAtMs && supervisor) {
        supervisorShareInr = split.supervisor;
        supervisor.totalMoneyInr += supervisorShareInr;

        projEvents.push({
          id: `ev-${seq}-5`,
          type: "DELIVERED",
          title: "Delivered to client",
          detail: "QC completed and final deliverables uploaded.",
          actorName: supervisor.fullName,
          actorRole: "SUPERVISOR",
          at: iso(deliveredAtMs ?? approvedAtMs - 6 * HOUR),
        });
        projEvents.push({
          id: `ev-${seq}-6`,
          type: "APPROVED",
          title: "Client approved delivery",
          detail: "Deliverables released and payouts queued.",
          actorName: client.fullName,
          actorRole: "CLIENT",
          at: iso(approvedAtMs),
        });

        projTransactions.push({
          id: `tx-${seq}-sup`,
          type: "SUPERVISOR_SHARE",
          direction: "OUT",
          amountMinor: supervisorShareInr,
          currency: "INR",
          inrEquivalentPaise: supervisorShareInr,
          fxRate: 1,
          providerRef: `sup_share_${seq}`,
          actorName: qqd.fullName,
          memo: `Supervisor 33% share (${supervisor.fullName})`,
          createdAt: iso(approvedAtMs + 3 * HOUR),
        });

        const netProjectMargin = quoteAmountInr - creditsApplied - doerCostInr - supervisorShareInr - gatewayFeeInr;
        const reserveHold = computeReserveHold(netProjectMargin);
        if (reserveHold > 0) {
          const isReleased = nowMs - approvedAtMs > 90 * DAY;
          reserves.push({
            id: `res-${seq}`,
            projectId,
            amountInr: reserveHold,
            status: isReleased ? "RELEASED" : "HELD",
            heldAt: iso(approvedAtMs),
            releaseAt: iso(approvedAtMs + 90 * DAY),
            releasedAt: isReleased ? iso(approvedAtMs + 90 * DAY) : null,
          });
          projTransactions.push({
            id: `tx-${seq}-res`,
            type: "RESERVE_HOLD",
            direction: "NONE",
            amountMinor: reserveHold,
            currency: "INR",
            inrEquivalentPaise: reserveHold,
            fxRate: 1,
            providerRef: null,
            actorName: "System",
            memo: "10% margin reserve held for 90 days",
            createdAt: iso(approvedAtMs),
          });
        }

        if (seq % 5 === 0 || seq === 101) {
          ratings.push({
            id: `rat-${seq}-c`,
            projectId,
            raterRole: "CLIENT",
            subjectType: "SUPERVISOR",
            subjectName: supervisor.fullName,
            stars: seq % 15 === 0 ? 4 : 5,
            comment: "Smooth turnaround and clear communication.",
            createdAt: iso(approvedAtMs + 10 * MINUTE),
          });
        }
      }

      if (status === "cancelled" && cancelledAtMs) {
        const isPartial = seq % 4 === 0;
        refundedInr = isPartial ? percentOf(quoteAmountInr, 50) : quoteAmountInr - gatewayFeeInr;
        refunds.push({
          id: `rfnd-${seq}`,
          projectId,
          kind: isPartial ? "PARTIAL" : "FULL",
          status: "processed",
          currency: "INR",
          amountMinor: refundedInr,
          inrEquivalentPaise: refundedInr,
          gatewayFeeRetainedInr: gatewayFeeInr,
          creditsReturnedInr: creditsApplied,
          reason: isPartial ? "Partial delivery scope mismatch" : "Cancelled before work started",
          recommendedByName: "Devika Nair",
          decidedByName: qqd.fullName,
          processedAt: iso(cancelledAtMs),
        });

        const cnNum = `CN/${getFinancialYear(cancelledAtMs).slice(2)}/${String(creditNoteSeq++).padStart(5, "0")}`;
        invoices.push({
          id: `cn-${seq}`,
          number: cnNum,
          type: "CREDIT_NOTE",
          financialYear: getFinancialYear(cancelledAtMs),
          projectId,
          projectCode: code,
          currency: "INR",
          taxableMinor: Math.round((refundedInr * 100) / 118),
          cgstMinor: 0,
          sgstMinor: 0,
          igstMinor: 0,
          totalMinor: refundedInr,
          totalInrPaise: refundedInr,
          clientGstin: client.clientProfile?.gstin ?? null,
          placeOfSupply: "03-PB",
          isExport: false,
          issuedAt: iso(cancelledAtMs),
        });

        projTransactions.push({
          id: `tx-${seq}-rfnd`,
          type: "REFUND",
          direction: "OUT",
          amountMinor: refundedInr,
          currency: "INR",
          inrEquivalentPaise: refundedInr,
          fxRate: 1,
          providerRef: `rfnd_rzp_${seq}`,
          actorName: qqd.fullName,
          memo: `Refund executed (${cnNum})`,
          createdAt: iso(cancelledAtMs),
        });
      }

      if (status === "completed" && seq === 148) {
        // One chargeback example so Chargebacks line in P&L is non-zero & verifiable
        chargebackInr = 4500_00;
        projTransactions.push({
          id: `tx-${seq}-cb`,
          type: "CHARGEBACK",
          direction: "OUT",
          amountMinor: chargebackInr,
          currency: "INR",
          inrEquivalentPaise: chargebackInr,
          fxRate: 1,
          providerRef: `disp_rzp_${seq}`,
          actorName: "Razorpay Dispute",
          memo: "Chargeback loss plus gateway dispute fee",
          createdAt: iso((approvedAtMs ?? paidAtMs) + 7 * DAY),
        });
      }
    }

    if (isPaid && seq % 23 === 0) {
      client.flagsCount += 1;
      flags.push({
        id: `flg-${seq}`,
        projectId,
        projectCode: code,
        reason: seq % 46 === 0 ? "quality" : "delay",
        detail: "Client requested priority check on timeline.",
        raisedAt: iso((paidAtMs ?? createdAtMs) + 18 * HOUR),
        resolvedAt: status === "completed" ? iso((paidAtMs ?? createdAtMs) + 22 * HOUR) : null,
      });
    }

    if (seq % 19 === 0) {
      client.ticketsCount += 1;
      tickets.push({
        id: `tkt-${seq}`,
        reference: `SUP-${String(seq).padStart(6, "0")}`,
        projectId,
        projectCode: code,
        userId: client.id,
        userName: client.fullName,
        category: status === "cancelled" ? "Refund request" : "Quality complaint",
        priority: seq % 38 === 0 ? "high" : "normal",
        status: status === "completed" || status === "cancelled" ? "resolved" : "in_progress",
        ownerName: seq % 2 === 0 ? "Devika Nair" : "Ishita Bose",
        resolution: status === "completed" ? "Resolved with updated deliverable." : null,
        createdAt: iso(createdAtMs + 8 * HOUR),
        updatedAt: iso(createdAtMs + 10 * HOUR),
      });
    }

    // For completed projects, deduct realized costs; for active paid projects, show accrued/projected margin cleanly
    const effectiveMarginInr = !isPaid
      ? 0
      : paidInr - refundedInr - creditsApplied - doerCostInr - supervisorShareInr - gatewayFeeInr - chargebackInr;

    const cancellationReason =
      status !== "cancelled"
        ? null
        : !isPaid
          ? i % 3 === 0
            ? "client_cancelled"
            : "quote_expired"
          : i % 2 === 0
            ? "refunded"
            : "support_cancelled";

    projects.push({
      id: projectId,
      code,
      title,
      category,
      status,
      urgency,
      clientId: client.id,
      clientName: client.fullName,
      clientSegment: client.clientProfile!.segment,
      acquisitionSource: client.clientProfile!.acquisitionSource,
      supervisorId: supervisor?.id ?? null,
      supervisorName: supervisor?.fullName ?? null,
      qqdId: isQuoted ? qqd.id : null,
      qqdName: isQuoted ? qqd.fullName : null,
      quoteCurrency: "INR",
      quoteAmountMinor: isQuoted ? quoteAmountInr : null,
      quoteAmountInr: isQuoted ? quoteAmountInr : null,
      paidInr,
      refundedInr,
      creditsRedeemedInr: creditsApplied,
      gatewayFeeInr,
      chargebackInr,
      doerCostInr,
      supervisorShareInr,
      marginInr: effectiveMarginInr,
      currentQueue,
      queueEnteredAt: queueEnteredAtMs ? iso(queueEnteredAtMs) : null,
      progressUpdatedAt: progressUpdatedAtMs ? iso(progressUpdatedAtMs) : null,
      deadlineUtc: deadlineMs !== null ? iso(deadlineMs) : null,
      createdAt: iso(createdAtMs),
      updatedAt: iso(approvedAtMs ?? cancelledAtMs ?? deliveredAtMs ?? paidAtMs ?? createdAtMs + 2 * HOUR),
      paidAt: paidAtMs ? iso(paidAtMs) : null,
      deliveredAt: deliveredAtMs ? iso(deliveredAtMs) : null,
      approvedAt: approvedAtMs ? iso(approvedAtMs) : null,
      cancelledAt: cancelledAtMs ? iso(cancelledAtMs) : null,
      cancellationReason,
      stalled,
    });

    eventsByProject[projectId] = projEvents;
    quotesByProject[projectId] = projQuotes;
    doersByProject[projectId] = doerAllocations;
    txByProject[projectId] = projTransactions;
  }

  /* 5. Config entries (FND-006 keys) & version history */
  const FOUNDER_NAME = "Vikramaditya Singh";
  const ADMIN_NAME = "Nandini Kulkarni";
  const entry = <K extends ConfigKey>(key: K, value: ConfigValueMap[K], version: number, updatedBy: string, updatedAgoDays: number): ConfigEntry<K> => ({
    key,
    value,
    version,
    updatedBy,
    updatedAt: ago(updatedAgoDays * DAY),
  });
  const configList: ConfigEntry[] = [
    entry("revenueSplit", { ...DEFAULT_REVENUE_SPLIT }, 2, FOUNDER_NAME, 21),
    entry(
      "rateReference",
      [
        { id: "rr-1", category: "writing-content", scopeBand: "small", currency: "INR", lowMinor: 1500_00, typicalMinor: 2500_00, highMinor: 4000_00 },
        { id: "rr-2", category: "writing-content", scopeBand: "medium", currency: "INR", lowMinor: 4000_00, typicalMinor: 6500_00, highMinor: 10000_00 },
        { id: "rr-3", category: "design", scopeBand: "medium", currency: "INR", lowMinor: 5000_00, typicalMinor: 9000_00, highMinor: 16000_00 },
        { id: "rr-4", category: "creative-media", scopeBand: "medium", currency: "INR", lowMinor: 6000_00, typicalMinor: 11000_00, highMinor: 18000_00 },
        { id: "rr-5", category: "it-software", scopeBand: "large", currency: "INR", lowMinor: 12000_00, typicalMinor: 22000_00, highMinor: 35000_00 },
        { id: "rr-6", category: "ai-agents-automations", scopeBand: "large", currency: "INR", lowMinor: 10000_00, typicalMinor: 18000_00, highMinor: 32000_00 },
        { id: "rr-7", category: "marketing", scopeBand: "medium", currency: "INR", lowMinor: 5500_00, typicalMinor: 9500_00, highMinor: 15000_00 },
        { id: "rr-8", category: "research-business", scopeBand: "large", currency: "INR", lowMinor: 8000_00, typicalMinor: 15000_00, highMinor: 28000_00 },
      ],
      1,
      FOUNDER_NAME,
      60,
    ),
    entry("levels", DEFAULT_DOER_LEVELS.map((l) => ({ ...l })), 1, ADMIN_NAME, 60),
    entry("levels.demotion", { ...DEFAULT_LEVEL_DEMOTION }, 1, ADMIN_NAME, 60),
    entry("categories", DEFAULT_CATEGORIES, 1, ADMIN_NAME, 60),
    entry("credits.capPct", DEFAULT_CREDIT_CAP_PCT, 1, FOUNDER_NAME, 60),
    entry("credits.referralAmountInrMinor", DEMO_CLIENT_REFERRAL_CREDIT_INR_MINOR, 1, FOUNDER_NAME, 60),
    entry("doerReferral.bonusInrMinor", DEFAULT_DOER_REFERRAL_BONUS_INR_MINOR, 1, FOUNDER_NAME, 60),
    entry("urgency", DEFAULT_URGENCY_TIERS, 1, ADMIN_NAME, 60),
    entry("sla", DEFAULT_SLA_TARGETS, 1, FOUNDER_NAME, 60),
    entry("tds", { ...DEFAULT_TDS_CONFIG }, 2, FOUNDER_NAME, 25),
    entry("reserve", { ...DEFAULT_RESERVE_CONFIG }, 1, FOUNDER_NAME, 60),
    entry("doer.concurrencyCap", DEFAULT_DOER_CONCURRENCY_CAP, 1, ADMIN_NAME, 60),
    entry("offer.expiryMinutes", DEFAULT_OFFER_EXPIRY_MINUTES, 1, ADMIN_NAME, 60),
    entry("revisions.free", DEFAULT_FREE_REVISIONS, 1, ADMIN_NAME, 60),
    entry("flags.max", DEFAULT_MAX_FLAGS, 1, ADMIN_NAME, 60),
    entry("uploads", { ...DEFAULT_UPLOAD_LIMITS, mimeAllowlist: [...DEFAULT_UPLOAD_LIMITS.mimeAllowlist] }, 1, ADMIN_NAME, 60),
    entry("currencies", [...DEFAULT_ENABLED_CURRENCIES], 1, FOUNDER_NAME, 60),
  ];
  const configs = Object.fromEntries(configList.map((c) => [c.key, c])) as Record<ConfigKey, ConfigEntry>;

  // Every key above version 1 has one history row per change, so history and audit agree.
  const configHistory: ConfigHistoryEntry[] = [
    {
      id: "cfgh-1",
      key: "revenueSplit",
      version: 2,
      beforeValue: { note: "PRD 2.4 tiered 35/45/55% doer cut and salaried supervisors" },
      afterValue: { supervisorPct: 33, doerPct: 33, platformPct: 34 },
      updatedBy: FOUNDER_NAME,
      updatedAt: ago(21 * DAY),
      reason: "PM decision: 33 / 33 / 34 split on the full quote.",
    },
    {
      id: "cfgh-2",
      key: "tds",
      version: 2,
      beforeValue: { section: "194J", ratePct: 10, annualThresholdInrMinor: 30_000_00 },
      afterValue: { section: "194J", ratePct: 10, annualThresholdInrMinor: 50_000_00 },
      updatedBy: FOUNDER_NAME,
      updatedAt: ago(25 * DAY),
      reason: "194J threshold raised to Rs 50,000 from FY 2025-26.",
    },
  ];

  /* 6. Blacklist & Ban History */
  const removedDoer = doerUsers[39]!;
  const blacklist: BlacklistEntry[] = [
    {
      id: "bl-1",
      hashType: "pan",
      maskedIdentifier: removedDoer.doerProfile!.maskedPan!,
      hashValue: removedDoer.doerProfile!.panHash!,
      reason: "Attempted off-platform client solicitation in project chat.",
      addedById: "u-admin-1",
      addedByName: "Nandini Kulkarni",
      addedByRole: "ADMIN",
      createdAt: ago(16 * DAY),
      linkedUserId: removedDoer.id,
    },
    {
      id: "bl-2",
      hashType: "phone",
      maskedIdentifier: "+91******0040",
      hashValue: removedDoer.doerProfile!.phoneHash,
      reason: "Associated phone number for removed doer R-1040.",
      addedById: "u-admin-1",
      addedByName: "Nandini Kulkarni",
      addedByRole: "ADMIN",
      createdAt: ago(16 * DAY),
      linkedUserId: removedDoer.id,
    },
    {
      id: "bl-3",
      hashType: "bank",
      maskedIdentifier: removedDoer.doerProfile!.maskedBankOrUpi!,
      hashValue: removedDoer.doerProfile!.bankHash!,
      reason: "Associated bank account hash for removed doer R-1040.",
      addedById: "u-admin-1",
      addedByName: "Nandini Kulkarni",
      addedByRole: "ADMIN",
      createdAt: ago(16 * DAY),
      linkedUserId: removedDoer.id,
    },
  ];

  const banHistory: BanHistoryEntry[] = [
    {
      id: "bh-1",
      userId: removedDoer.id,
      action: "remove",
      reason: "Attempted off-platform client solicitation in project chat.",
      actorId: "u-admin-1",
      actorName: "Nandini Kulkarni",
      actorRole: "ADMIN",
      payoutQueuedInr: 1850_00,
      createdAt: ago(16 * DAY),
    },
    {
      id: "bh-2",
      userId: doerUsers[38]!.id,
      action: "suspend",
      reason: "Repeated missed deadlines pending supervisor review.",
      actorId: "u-admin-1",
      actorName: "Nandini Kulkarni",
      actorRole: "ADMIN",
      payoutQueuedInr: null,
      createdAt: ago(5 * DAY),
    },
  ];

  /* 7. Manual P&L Fixed Salaries & Opex for current + previous 2 months */
  const manualPnl: Record<string, ManualPnlEntry> = {};
  for (let mOffset = 0; mOffset < 4; mOffset++) {
    const key = getMonthKey(nowMs - mOffset * 30 * DAY);
    manualPnl[key] = {
      period: key,
      salariesInrMinor: 1_85_000_00, // QQD + Support fixed staff salaries (Rs 1.85 L / month)
      otherOpexInrMinor: 42_000_00, // Infra, screening AI, compliance (Rs 42,000 / month)
      updatedByName: "Vikramaditya Singh",
      updatedAt: ago((mOffset * 28 + 2) * DAY),
    };
  }

  /* 8. Audit logs: one row per money movement, role change, moderation decision and config change,
   *    derived from the seeded records above so every project audit panel has data (AC-32). */
  auditLogs.push(
    ...buildSeedAudit({
      staffUsers,
      users: [...staffUsers, ...doerUsers, ...clientUsers],
      projects,
      quotesByProject,
      txByProject,
      payouts,
      refunds,
      reserves,
      banHistory,
      configHistory,
      ago,
    }),
  );

  /* 9. Live operational alerts (PRD 21.5) */
  const liveAlerts: LiveAlertItem[] = [
    {
      id: "alrt-1",
      severity: "high",
      type: "held_queue_age",
      title: "Held message queue older than 30 minutes",
      detail: "2 held messages waiting for supervisor/QQD review (oldest 42 min).",
      since: ago(42 * MINUTE),
    },
    {
      id: "alrt-2",
      severity: "high",
      type: "disbursement_age",
      title: "Disbursement queue older than 24 hours",
      detail: "5 approved projects awaiting QQD payout execution (oldest 29 hours).",
      since: ago(29 * HOUR),
      projectId: "proj-0177",
      projectCode: "AX-000277",
    },
    {
      id: "alrt-3",
      severity: "high",
      type: "progress_stale_48h",
      title: "Active projects with no progress update for 48 hours",
      detail: "6 active projects have crossed 48 hours since last supervisor update.",
      since: ago(53 * HOUR),
      projectId: "proj-0030",
      projectCode: "AX-000130",
    },
    {
      id: "alrt-4",
      severity: "critical",
      type: "quote_sla_breach",
      title: "Quotes waiting longer than 30 minutes",
      detail: "4 tasks waiting in QQD quote queue past 30 minutes.",
      since: ago(48 * MINUTE),
      projectId: "proj-0001",
      projectCode: "AX-000101",
    },
    {
      id: "alrt-5",
      severity: "medium",
      type: "file_scan_backlog",
      title: "File scan backlog elevated",
      detail: "18 uploaded attachments currently queued for malware scanning (threshold: 50).",
      since: ago(19 * MINUTE),
    },
  ];

  return {
    piiVault,
    users: [...staffUsers, ...doerUsers, ...clientUsers],
    projects,
    eventsByProject,
    quotesByProject,
    doersByProject,
    txByProject,
    payouts,
    refunds,
    reserves,
    invoices,
    flags,
    tickets,
    ratings,
    auditLogs,
    configs,
    configHistory,
    blacklist,
    banHistory,
    manualPnl,
    liveAlerts,
    heldMessagesCount: 3,
    heldMessagesOldestAgeMinutes: 42,
    supportQueueCount: tickets.filter((t) => t.status !== "resolved" && t.status !== "closed").length,
    supportBreachedCount: 2,
    supportOldestAgeMinutes: 195,
  };
}

const SYSTEM_ACTOR = { id: "system", name: "System", role: "SYSTEM" as const };
const OFFICE_IP = "103.21.44.18";

function buildSeedAudit(input: {
  staffUsers: DirectoryUser[];
  users: DirectoryUser[];
  projects: ProjectLedgerRow[];
  quotesByProject: Record<string, QuoteHistoryRecord[]>;
  txByProject: Record<string, LedgerTransactionRecord[]>;
  payouts: PayoutRecord[];
  refunds: RefundRecord[];
  reserves: ReserveRecord[];
  banHistory: BanHistoryEntry[];
  configHistory: ConfigHistoryEntry[];
  ago: (ms: number) => string;
}): AuditLogEntry[] {
  const rows: AuditLogEntry[] = [];
  let seq = 0;
  const founder = input.staffUsers.find((u) => u.role === "FOUNDER")!;
  const staffByName = new Map(input.staffUsers.map((u) => [u.fullName, u]));
  const actorFor = (name: string | null | undefined): AuditLogEntry["actor"] => {
    const u = name ? staffByName.get(name) : undefined;
    return u ? { id: u.id, name: u.fullName, role: u.role } : SYSTEM_ACTOR;
  };
  const push = (row: Omit<AuditLogEntry, "id" | "ip"> & { ip?: string }) => {
    seq += 1;
    rows.push({
      ...row,
      id: `aud-s-${String(seq).padStart(4, "0")}`,
      ip: row.ip ?? (row.actor.role === "SYSTEM" ? "internal" : OFFICE_IP),
    });
  };
  const projectById = new Map(input.projects.map((p) => [p.id, p]));
  const projectTarget = (projectId: string) => ({
    type: "project" as const,
    id: projectId,
    label: projectById.get(projectId)?.code ?? projectId,
  });

  // Money: quotes, captures, credits, chargebacks, supervisor shares (from the transaction trail).
  for (const p of input.projects) {
    for (const q of input.quotesByProject[p.id] ?? []) {
      push({
        at: q.setAt,
        actor: actorFor(q.setByName),
        action: "QUOTE_SET",
        target: projectTarget(p.id),
        before: { quoteAmountMinor: null },
        after: { version: q.version, amountMinor: q.amountMinor, currency: q.currency, deliveryDurationHours: q.deliveryDurationHours },
        reason: null,
      });
    }
    for (const tx of input.txByProject[p.id] ?? []) {
      if (tx.type === "CLIENT_PAYMENT") {
        push({
          at: tx.createdAt,
          actor: SYSTEM_ACTOR,
          action: "PAYMENT_CAPTURED",
          target: projectTarget(p.id),
          before: null,
          after: { amountMinor: tx.amountMinor, currency: tx.currency, inrEquivalentPaise: tx.inrEquivalentPaise, providerRef: tx.providerRef },
          reason: null,
        });
      } else if (tx.type === "CREDIT_REDEMPTION") {
        push({
          at: tx.createdAt,
          actor: SYSTEM_ACTOR,
          action: "CREDITS_REDEEMED",
          target: projectTarget(p.id),
          before: null,
          after: { amountInrPaise: tx.inrEquivalentPaise },
          reason: null,
        });
      } else if (tx.type === "CHARGEBACK") {
        push({
          at: tx.createdAt,
          actor: SYSTEM_ACTOR,
          action: "CHARGEBACK_RECORDED",
          target: projectTarget(p.id),
          before: null,
          after: { amountInrPaise: tx.inrEquivalentPaise, providerRef: tx.providerRef },
          reason: null,
        });
      } else if (tx.type === "SUPERVISOR_SHARE") {
        push({
          at: tx.createdAt,
          actor: actorFor(tx.actorName),
          action: "PAYOUT_EXECUTED",
          target: projectTarget(p.id),
          before: { status: "awaiting_execution" },
          after: { kind: "SUPERVISOR_SHARE", grossPaise: tx.inrEquivalentPaise, providerRef: tx.providerRef, status: "processed" },
          reason: null,
        });
      }
    }
  }

  // Money: doer payouts that were executed.
  for (const po of input.payouts) {
    if (po.status !== "processed" || !po.processedAt || !po.projectId) continue;
    push({
      at: po.processedAt,
      actor: actorFor(po.executedByName),
      action: "PAYOUT_EXECUTED",
      target: projectTarget(po.projectId),
      before: { status: "awaiting_execution" },
      after: { kind: po.kind, recipientCode: po.recipientCode, grossPaise: po.grossPaise, tdsPaise: po.tdsPaise, netPaise: po.netPaise, utr: po.utr, status: "processed" },
      reason: null,
    });
  }

  // Money: refunds.
  for (const r of input.refunds) {
    if (!r.processedAt) continue;
    push({
      at: r.processedAt,
      actor: actorFor(r.decidedByName),
      action: "REFUND_EXECUTED",
      target: projectTarget(r.projectId),
      before: { status: "recommended", recommendedBy: r.recommendedByName },
      after: { kind: r.kind, amountMinor: r.amountMinor, currency: r.currency, gatewayFeeRetainedInr: r.gatewayFeeRetainedInr, status: r.status },
      reason: r.reason,
    });
  }

  // Money: reserve hold and release.
  for (const rs of input.reserves) {
    push({
      at: rs.heldAt,
      actor: SYSTEM_ACTOR,
      action: "RESERVE_HELD",
      target: projectTarget(rs.projectId),
      before: null,
      after: { amountInr: rs.amountInr, releaseAt: rs.releaseAt },
      reason: null,
    });
    if (rs.releasedAt) {
      push({
        at: rs.releasedAt,
        actor: SYSTEM_ACTOR,
        action: "RESERVE_RELEASED",
        target: projectTarget(rs.projectId),
        before: { status: "HELD", amountInr: rs.amountInr },
        after: { status: "RELEASED" },
        reason: null,
      });
    }
  }

  // Roles: every staff member other than the founder was appointed by the founder.
  for (const u of input.staffUsers) {
    if (u.role === "FOUNDER") continue;
    push({
      at: u.createdAt,
      actor: { id: founder.id, name: founder.fullName, role: founder.role },
      action: "ROLE_APPOINTED",
      target: { type: "user", id: u.id, label: `${u.fullName} (${u.role})` },
      before: null,
      after: { role: u.role, status: "active" },
      reason: `Appointed as ${u.role.toLowerCase()}.`,
    });
  }

  // Moderation: account actions from the ban history, and one held-message decision.
  const usersById = new Map(input.users.map((u) => [u.id, u]));
  for (const b of input.banHistory) {
    const target = usersById.get(b.userId);
    const label = target ? `${target.fullName} (${target.doerProfile?.doerCode ?? target.role})` : b.userId;
    push({
      at: b.createdAt,
      actor: { id: b.actorId, name: b.actorName, role: b.actorRole },
      action: b.action === "remove" ? "USER_REMOVED" : b.action === "suspend" ? "USER_SUSPENDED" : "USER_REINSTATED",
      target: { type: "user", id: b.userId, label },
      before: { status: "active" },
      after:
        b.action === "remove"
          ? { status: "removed", payoutQueuedInr: b.payoutQueuedInr, blacklisted: ["pan", "phone", "bank"] }
          : { status: b.action === "suspend" ? "suspended" : "active" },
      reason: b.reason,
    });
  }
  push({
    at: input.ago(2 * DAY),
    actor: actorFor("Kabir Malhotra"),
    action: "MESSAGE_MODERATED",
    target: { type: "message", id: "msg-881", label: "AX-000142" },
    before: { state: "held", heldReason: "contact_details" },
    after: { state: "removed" },
    reason: "Phone number shared in the client thread.",
    ip: "103.54.18.9",
  });

  // Config: one row per recorded version change.
  for (const h of input.configHistory) {
    push({
      at: h.updatedAt,
      actor: actorFor(h.updatedBy ?? undefined),
      action: "CONFIG_CHANGED",
      target: { type: "config", id: h.key, label: h.key },
      before: { version: h.version - 1, value: h.beforeValue },
      after: { version: h.version, value: h.afterValue },
      reason: h.reason ?? null,
    });
  }

  return rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
