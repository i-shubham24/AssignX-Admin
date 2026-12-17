import type { Minor } from "./money";
import { percentOf } from "./money";
import {
  DEFAULT_RESERVE_CONFIG,
  DEFAULT_REVENUE_SPLIT,
  DEFAULT_TDS_CONFIG,
} from "./config";

export interface RevenueSplitResult {
  supervisor: Minor;
  doerPool: Minor;
  platform: Minor;
}

/**
 * 33% supervisor, 33% doer pool, 34% AssignX by default (override decision 1).
 * Uses integer math only; remainder goes to AssignX so parts always sum exactly to quoteInr.
 */
export function revenueSplit(
  quoteInr: Minor,
  split: { supervisorPct: number; doerPct: number } = DEFAULT_REVENUE_SPLIT,
): RevenueSplitResult {
  const safeQuote = Math.max(0, Math.trunc(quoteInr));
  const supervisor = percentOf(safeQuote, split.supervisorPct);
  const doerPool = percentOf(safeQuote, split.doerPct);
  const platform = safeQuote - supervisor - doerPool;
  return { supervisor, doerPool, platform };
}

export interface TdsComputation {
  grossPaise: Minor;
  tdsPaise: Minor;
  netPaise: Minor;
  cumulativeAfterPaise: Minor;
  thresholdCrossed: boolean;
}

/**
 * Section 194J TDS: 10% on cumulative FY payments once over Rs 50,000.
 * When a doer crosses the threshold mid-year, TDS applies to the full cumulative FY total,
 * catching up on prior untaxed FY payouts (capped at the current payout gross).
 */
export function computeCumulativeTds(
  grossPaise: Minor,
  fyPaidBeforePaise: Minor,
  fyTdsDeductedBeforePaise: Minor,
  ratePct: number = DEFAULT_TDS_CONFIG.ratePct,
  thresholdPaise: Minor = DEFAULT_TDS_CONFIG.annualThresholdInrMinor,
): TdsComputation {
  const gross = Math.max(0, Math.trunc(grossPaise));
  const before = Math.max(0, Math.trunc(fyPaidBeforePaise));
  const tdsBefore = Math.max(0, Math.trunc(fyTdsDeductedBeforePaise));
  const cumulativeAfter = before + gross;

  if (cumulativeAfter <= thresholdPaise || gross === 0) {
    return {
      grossPaise: gross,
      tdsPaise: 0,
      netPaise: gross,
      cumulativeAfterPaise: cumulativeAfter,
      thresholdCrossed: false,
    };
  }

  const totalCumulativeTds = percentOf(cumulativeAfter, ratePct);
  const catchupOrIncremental = Math.max(0, totalCumulativeTds - tdsBefore);
  const tdsPaise = Math.min(gross, catchupOrIncremental);
  return {
    grossPaise: gross,
    tdsPaise,
    netPaise: gross - tdsPaise,
    cumulativeAfterPaise: cumulativeAfter,
    thresholdCrossed: true,
  };
}

export function computeReserveHold(marginPaise: Minor, reservePct: number = DEFAULT_RESERVE_CONFIG.pct): Minor {
  if (marginPaise <= 0) return 0;
  return percentOf(marginPaise, reservePct);
}
