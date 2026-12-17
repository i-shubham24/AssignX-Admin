import type {
  CategoryConfig,
  ConfigKey,
  DoerLevelRule,
  LevelDemotionRule,
  RateReferenceRow,
  ReserveConfig,
  RevenueSplitConfig,
  SlaTargetConfig,
  TdsConfig,
  UploadLimitsConfig,
  UrgencyTierConfig,
} from "@/types/domain";
import { DOER_REFERRAL_BONUS_MAX_INR_MINOR, DOER_REFERRAL_BONUS_MIN_INR_MINOR } from "./config";
import { CURRENCIES } from "./money";

/**
 * Display text and rules for every config key. AX-006 returns only
 * `{ key, value, version, updatedBy, updatedAt }`, so labels live here.
 */
export interface ConfigKeyMeta {
  label: string;
  tab: string;
  description: string;
  /** Needs a fresh authenticator code before saving (money and payout rules). */
  stepUp: boolean;
  /** Only the founder may save. */
  founderOnly: boolean;
  /** Not in FND-006 yet; proposed in docs/BACKEND-ASKS.md. */
  proposed?: boolean;
}

export const CONFIG_META: Record<ConfigKey, ConfigKeyMeta> = {
  revenueSplit: {
    label: "Revenue split",
    tab: "Revenue split",
    description: "How each quote is shared between the supervisor, the doer pool and AssignX.",
    stepUp: true,
    founderOnly: true,
    proposed: true,
  },
  rateReference: {
    label: "Rate reference",
    tab: "Rate reference",
    description: "Internal price bands by category and scope that QQD uses when quoting. Clients never see these.",
    stepUp: true,
    founderOnly: false,
  },
  levels: {
    label: "Doer levels",
    tab: "Doer levels",
    description: "Projects completed and minimum rating needed for each doer level.",
    stepUp: true,
    founderOnly: false,
  },
  "levels.demotion": {
    label: "Level demotion",
    tab: "Demotion",
    description: "When a doer drops a level because of low ratings.",
    stepUp: false,
    founderOnly: false,
    proposed: true,
  },
  categories: {
    label: "Categories and questions",
    tab: "Categories",
    description: "The service categories clients can pick, the expert labels they see, and the questions each one asks.",
    stepUp: false,
    founderOnly: false,
  },
  "credits.capPct": {
    label: "Credit cap",
    tab: "Credit cap",
    description: "The most of any quote a client can pay with referral credits.",
    stepUp: true,
    founderOnly: false,
  },
  "credits.referralAmountInrMinor": {
    label: "Client referral credit",
    tab: "Client referral",
    description: "Credit a client earns when someone they refer pays for a first project.",
    stepUp: true,
    founderOnly: false,
  },
  "doerReferral.bonusInrMinor": {
    label: "Doer referral bonus",
    tab: "Doer referral",
    description: "Cash bonus a doer earns for referring another doer. Must stay between Rs 100 and Rs 200.",
    stepUp: true,
    founderOnly: false,
  },
  urgency: {
    label: "Urgency tiers",
    tab: "Urgency",
    description: "What clients see for each delivery speed, and the internal pricing guidance for each.",
    stepUp: false,
    founderOnly: false,
    proposed: true,
  },
  sla: {
    label: "Queue targets",
    tab: "Queue targets",
    description: "How long work may wait in each queue before it is late, and who hears about it. Active work is measured against the project deadline instead.",
    stepUp: false,
    founderOnly: false,
  },
  tds: {
    label: "TDS on doer payouts",
    tab: "TDS",
    description: "Section, rate and yearly threshold for tax deducted from doer payouts.",
    stepUp: true,
    founderOnly: false,
  },
  reserve: {
    label: "Chargeback reserve",
    tab: "Reserve",
    description: "Share of each project's margin held back, and for how long.",
    stepUp: true,
    founderOnly: false,
  },
  "doer.concurrencyCap": {
    label: "Doer project limit",
    tab: "Doer limit",
    description: "The most active projects one doer can hold at a time.",
    stepUp: false,
    founderOnly: false,
  },
  "offer.expiryMinutes": {
    label: "Offer expiry",
    tab: "Offer expiry",
    description: "Minutes a doer has to accept an offer before it lapses.",
    stepUp: false,
    founderOnly: false,
  },
  "revisions.free": {
    label: "Free revisions",
    tab: "Revisions",
    description: "Revision rounds a client gets at no extra cost.",
    stepUp: false,
    founderOnly: false,
  },
  "flags.max": {
    label: "Flag limit",
    tab: "Flags",
    description: "The most times a client can flag one project.",
    stepUp: false,
    founderOnly: false,
  },
  uploads: {
    label: "Upload limits",
    tab: "Uploads",
    description: "File count, file size and allowed file types for client uploads.",
    stepUp: false,
    founderOnly: false,
  },
  currencies: {
    label: "Currencies",
    tab: "Currencies",
    description: "Currencies a quote can be set in. Quotes are INR only for now.",
    stepUp: true,
    founderOnly: true,
  },
};

export const CONFIG_KEYS = Object.keys(CONFIG_META) as ConfigKey[];

export function isConfigKey(key: unknown): key is ConfigKey {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(CONFIG_META, key);
}

const isInt = (n: unknown, min: number, max: number) =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

/**
 * Checks a config value. The demo store and the edit screen use the same rules, and the
 * backend validates again against its own FND-006 schemas.
 */
export function validateConfigValue(key: ConfigKey, raw: unknown): string | null {
  if (raw === null || raw === undefined) return "This setting has no value yet.";
  switch (key) {
    case "revenueSplit": {
      const v = raw as RevenueSplitConfig;
      if ([v.supervisorPct, v.doerPct, v.platformPct].some((n) => !isInt(n, 0, 100))) {
        return "Each share must be a whole number from 0 to 100.";
      }
      if (v.supervisorPct + v.doerPct + v.platformPct !== 100) {
        return "Supervisor, doer pool and AssignX shares must add up to 100%.";
      }
      return null;
    }
    case "rateReference": {
      const rows = raw as RateReferenceRow[];
      if (!Array.isArray(rows)) return "Rate reference must be a list.";
      for (const r of rows) {
        if (!r.category?.trim()) return "Every rate row needs a category.";
        if (!(r.lowMinor >= 0 && r.typicalMinor >= r.lowMinor && r.highMinor >= r.typicalMinor)) {
          return `Rates for ${r.category} (${r.scopeBand}) must go low, then typical, then high.`;
        }
      }
      return null;
    }
    case "levels": {
      const levels = raw as DoerLevelRule[];
      if (!Array.isArray(levels) || levels.length === 0) return "At least one level is needed.";
      for (const l of levels) {
        if (!isInt(l.minProjects, 0, 100_000)) return `Level ${l.level} needs a minimum project count of 0 or more.`;
        if (l.minRating !== null && !(typeof l.minRating === "number" && l.minRating >= 0 && l.minRating <= 5)) {
          return `Level ${l.level} minimum rating must be between 0 and 5.`;
        }
      }
      return null;
    }
    case "levels.demotion": {
      const v = raw as LevelDemotionRule;
      if (!(typeof v.avgBelow === "number" && v.avgBelow > 0 && v.avgBelow <= 5)) return "Rating must be between 0 and 5.";
      if (!isInt(v.window, 1, 100)) return "Window must be 1 to 100 projects.";
      return null;
    }
    case "categories": {
      const cats = raw as CategoryConfig[];
      if (!Array.isArray(cats) || cats.length === 0) return "Keep at least one category.";
      const slugs = new Set<string>();
      for (const c of cats) {
        const slug = c.slug?.trim();
        if (!slug) return "Every category needs a short web name.";
        if (slugs.has(slug)) return `Two categories share the web name ${slug}.`;
        slugs.add(slug);
        if (!c.label?.trim() || !c.expertLabel?.trim()) return `Category ${slug} needs a name and an expert label.`;
      }
      return null;
    }
    case "credits.capPct":
      return isInt(raw, 0, 100) ? null : "Credit cap must be a whole number from 0% to 100%.";
    case "credits.referralAmountInrMinor":
      return isInt(raw, 0, 100_000_00) ? null : "Client referral credit must be 0 or more.";
    case "doerReferral.bonusInrMinor":
      return isInt(raw, DOER_REFERRAL_BONUS_MIN_INR_MINOR, DOER_REFERRAL_BONUS_MAX_INR_MINOR)
        ? null
        : "Doer referral bonus must stay between Rs 100 and Rs 200.";
    case "urgency": {
      const tiers = raw as UrgencyTierConfig[];
      for (const t of tiers) {
        if (!t.clientDescription?.trim() || !t.guidance?.trim()) return `Fill in both texts for ${t.label}.`;
      }
      return null;
    }
    case "sla": {
      const rows = raw as SlaTargetConfig[];
      for (const r of rows) {
        if (!isInt(r.targetMinutes, 1, 525_600)) return `${r.label}: target must be at least 1 minute.`;
        if (!isInt(r.escalateAfterMinutes, 1, 525_600)) return `${r.label}: escalation must be at least 1 minute.`;
        if (r.escalateAfterMinutes < r.targetMinutes) return `${r.label}: escalation can't come before the target.`;
        if (!r.escalateTo?.trim()) return `${r.label}: say who hears about it.`;
      }
      return null;
    }
    case "tds": {
      const v = raw as TdsConfig;
      if (!v.section?.trim()) return "TDS section is required.";
      if (!(typeof v.ratePct === "number" && v.ratePct >= 0 && v.ratePct <= 30)) return "TDS rate must be between 0% and 30%.";
      if (!isInt(v.annualThresholdInrMinor, 0, Number.MAX_SAFE_INTEGER)) return "Yearly threshold must be 0 or more.";
      return null;
    }
    case "reserve": {
      const v = raw as ReserveConfig;
      if (!(typeof v.pct === "number" && v.pct >= 0 && v.pct <= 50)) return "Reserve must be between 0% and 50%.";
      if (!isInt(v.holdDays, 1, 365)) return "Hold time must be 1 to 365 days.";
      return null;
    }
    case "doer.concurrencyCap":
      return isInt(raw, 1, 20) ? null : "Doer project limit must be 1 to 20.";
    case "offer.expiryMinutes":
      return isInt(raw, 5, 10_080) ? null : "Offer expiry must be 5 minutes to 7 days.";
    case "revisions.free":
      return isInt(raw, 0, 20) ? null : "Free revisions must be 0 to 20.";
    case "flags.max":
      return isInt(raw, 1, 20) ? null : "Flag limit must be 1 to 20.";
    case "uploads": {
      const v = raw as UploadLimitsConfig;
      if (!isInt(v.maxFiles, 1, 50)) return "Files per upload must be 1 to 50.";
      if (!isInt(v.maxFileBytes, 1, Number.MAX_SAFE_INTEGER)) return "Size per file must be more than 0.";
      if (!isInt(v.maxTotalBytes, v.maxFileBytes, Number.MAX_SAFE_INTEGER)) return "Total size can't be smaller than one file.";
      if (!Array.isArray(v.mimeAllowlist) || v.mimeAllowlist.length === 0) return "Allow at least one file type.";
      if (v.mimeAllowlist.some((m) => !/^[a-z]+\/[a-z0-9.+-]+$/i.test(m))) return "File types must look like application/pdf.";
      return null;
    }
    case "currencies": {
      const list = raw as string[];
      if (!Array.isArray(list) || list.length === 0) return "Keep at least one currency.";
      if (!list.includes("INR")) return "INR must stay on.";
      if (list.some((c) => !(CURRENCIES as readonly string[]).includes(c))) return "Unknown currency in the list.";
      return null;
    }
    default:
      return null;
  }
}
