/**
 * Round 2 guarantees (gaps AD-01 to AD-36). Fixture shapes follow
 * assignX-backend documentation/backend-audit/backend-tickets.md (AX-001 to AX-010, FND-006)
 * as noted on each test; the demo store is held to the same rules the server will enforce.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as db from "@/demo/db";
import { adaptAnalytics, adaptConfigHistory, adaptConfigList, adaptOverview } from "@/api/adapters";
import { blacklistBody } from "@/api/admin";
import { call, GET, onSessionExpired } from "@/api/client";
import { buildXlsx, buildCsv, type ExportTable } from "@/lib/export-file";
import { fyQuarterRange, istDayEndMs, istDayStartMs, toIstIsoDate } from "@/lib/datetime";
import { adminError } from "@/lib/user-error";
import type { AuditAction, ProjectLedgerRow } from "@/types/domain";

const FOUNDER = () => db.findDemoOperatorByRole("FOUNDER");
const ADMIN = () => db.findDemoOperatorByRole("ADMIN");

function catchError(fn: () => unknown): { status?: number; code?: string; message: string } {
  try {
    fn();
  } catch (e) {
    const err = e as Error & { status?: number; code?: string };
    return { status: err.status, code: err.code, message: err.message };
  }
  throw new Error("Expected the call to throw");
}

function latestAudit(): { action: AuditAction; actorId: string; targetId: string } {
  const top = db.listAuditLogs({}).items[0]!;
  return { action: top.action, actorId: top.actor.id, targetId: top.target.id };
}

function allLedgerRows(): ProjectLedgerRow[] {
  const rows: ProjectLedgerRow[] = [];
  for (let page = 1; ; page += 1) {
    const res = db.listLedgerProjects({ page, pageSize: 100 });
    rows.push(...res.items);
    if (rows.length >= res.total || res.items.length === 0) break;
  }
  return rows;
}

beforeEach(() => {
  db.resetDemoDb();
});

describe("AD-01 last founder and cross-surface rules (AX-004)", () => {
  it("rejects demoting the last founder through the appoint form with 422", () => {
    const founder = FOUNDER();
    const err = catchError(() =>
      db.mutateRole(
        {
          action: "appoint",
          email: founder.email,
          fullName: "Founder Test",
          phoneE164: "+919800000111",
          role: "ADMIN",
          reason: "Trying to demote myself",
        },
        founder.id,
      ),
    );
    expect(err.status).toBe(422);
  });

  it("rejects revoking the last active founder with 422", () => {
    const founder = FOUNDER();
    const founders = db.listStaff().filter((u) => u.role === "FOUNDER" && u.status === "active");
    for (const other of founders.filter((u) => u.id !== founder.id)) {
      db.mutateRole({ action: "revoke", email: other.email, role: "FOUNDER", reason: "Leaving the company" }, founder.id);
    }
    const err = catchError(() =>
      db.mutateRole({ action: "revoke", email: founder.email, role: "FOUNDER", reason: "Revoke the last founder" }, founder.id),
    );
    expect(err.status).toBe(422);
    expect(err.code).toBe("LAST_FOUNDER");
  });

  it("returns 409 when a client's email or phone is used for staff", () => {
    const client = db.listPeople({ role: "CLIENT", pageSize: 100 }).items[0]!;
    const byEmail = catchError(() =>
      db.mutateRole(
        { action: "appoint", email: client.email, fullName: "New Staff", phoneE164: "+919800000222", role: "SUPPORT", reason: "Hiring support" },
        FOUNDER().id,
      ),
    );
    expect(byEmail.status).toBe(409);
    const byPhone = catchError(() =>
      db.mutateRole(
        { action: "appoint", email: "fresh.staff@assignx.internal", fullName: "New Staff", phoneE164: client.phoneE164, role: "SUPPORT", reason: "Hiring support" },
        FOUNDER().id,
      ),
    );
    expect(byPhone.status).toBe(409);
  });
});

describe("AD-31 / AX-006 config versions", () => {
  it("returns 409 on a stale expectedVersion and bumps the version on success", () => {
    const entry = db.listConfigs().find((c) => c.key === "tds")!;
    const version = entry.version;
    const value = structuredClone(entry.value);
    const stale = catchError(() => db.updateConfig("tds", { value: value as never, expectedVersion: version - 1 }, FOUNDER().id));
    expect(stale.status).toBe(409);
    const res = db.updateConfig("tds", { value: value as never, expectedVersion: version }, FOUNDER().id);
    expect(res).toEqual({ key: "tds", version: version + 1 });
  });

  it("only uses FND-006 key names", () => {
    const keys = db.listConfigs().map((c) => c.key).sort();
    expect(keys).toContain("revenueSplit");
    expect(keys).toContain("credits.capPct");
    expect(keys).not.toContain("tds_settings");
    expect(keys).not.toContain("doer_levels");
  });
});

describe("AD-09 every privileged action writes an audit entry", () => {
  it("roles, bans, blacklist, config, manual P&L, PII and exports", () => {
    const founder = FOUNDER();
    const admin = ADMIN();

    db.mutateRole(
      { action: "appoint", email: "audit.check@assignx.internal", fullName: "Audit Check", phoneE164: "+919811100099", role: "SUPPORT", reason: "Testing audit" },
      admin.id,
    );
    expect(latestAudit()).toMatchObject({ action: "ROLE_APPOINTED", actorId: admin.id });

    const client = db.listPeople({ role: "CLIENT", status: "active", pageSize: 100 }).items[0]!;
    db.banUser({ userId: client.id, action: "suspend", reason: "Chargeback abuse" }, admin.id);
    expect(latestAudit()).toMatchObject({ action: "USER_SUSPENDED", targetId: client.id });

    const entry = db.addBlacklistEntry({ hashType: "phone", rawIdentifier: "+919811122233", reason: "Known fraud number" }, admin.id);
    expect(latestAudit()).toMatchObject({ action: "BLACKLIST_ADDED", targetId: entry.id });
    db.removeBlacklistEntry(entry.id, undefined, admin.id);
    expect(latestAudit()).toMatchObject({ action: "BLACKLIST_REMOVED", targetId: entry.id });

    const reserve = db.listConfigs().find((c) => c.key === "reserve")!;
    db.updateConfig("reserve", { value: structuredClone(reserve.value) as never, expectedVersion: reserve.version }, founder.id);
    expect(latestAudit().action).toBe("CONFIG_CHANGED");

    db.updateManualPnl({ period: "2026-11", salariesInrMinor: 10_000_00, otherOpexInrMinor: 2_000_00 }, founder.id);
    expect(latestAudit().action).toBe("PNL_MANUAL_COST_UPDATED");

    const doer = db.listPeople({ role: "DOER", pageSize: 100 }).items[0]!;
    db.unmaskPersonPii(doer.id, "Checking bank before payout", founder.id);
    expect(latestAudit()).toMatchObject({ action: "PII_VIEWED", targetId: doer.id });

    const today = toIstIsoDate(Date.now());
    db.startExportJob({ type: "invoices", from: today, to: today, format: "csv" }, admin.id);
    expect(latestAudit().action).toBe("EXPORT_CREATED");
    db.startExportJob({ type: "tds", from: today, to: today, format: "csv" }, founder.id);
    expect(latestAudit().action).toBe("EXPORT_PII");
  });

  it("rejects a manual P&L reason shorter than 3 characters (AD-11)", () => {
    const err = catchError(() =>
      db.updateManualPnl({ period: "2026-11", salariesInrMinor: 100, otherOpexInrMinor: 100, reason: "x" }, FOUNDER().id),
    );
    expect(err.status).toBe(400);
  });

  it("no API call can change or delete audit rows", () => {
    const src = readFileSync(join(process.cwd(), "src/api/admin.ts"), "utf8");
    expect(src).not.toMatch(/(PUT|PATCH|DELETE)\(\s*[`"']\/api\/v1\/admin\/audit/);
  });
});

describe("AD-03 seeded audit trail", () => {
  it("has an audit row for every quote and captured payment", () => {
    const count = (action: AuditAction) => db.listAuditLogs({ action }).total;
    const rows = allLedgerRows();
    const quoted = rows.filter((p) => p.quoteAmountInr !== null).length;
    const paid = rows.filter((p) => p.paidAt !== null).length;
    expect(count("QUOTE_SET")).toBeGreaterThanOrEqual(quoted);
    expect(count("PAYMENT_CAPTURED")).toBeGreaterThanOrEqual(paid);
    expect(count("RESERVE_HELD")).toBeGreaterThan(0);
  });
});

describe("AD-09b P&L reconciles to the project ledger", () => {
  it("totals equal independent sums over ledger rows paid in the range", () => {
    const { from, to } = fyQuarterRange(2026, 3); // Oct to Dec 2026
    const report = db.getPnlReport({ from, to, groupBy: "category" });
    const fromMs = istDayStartMs(from);
    const toMs = istDayEndMs(to);
    const paid = allLedgerRows().filter((p) => p.paidAt && p.paidInr > 0 && Date.parse(p.paidAt) >= fromMs && Date.parse(p.paidAt) <= toMs);
    expect(paid.length).toBeGreaterThan(0);

    let gross = 0;
    let refunds = 0;
    let doer = 0;
    let sup = 0;
    let fees = 0;
    let cb = 0;
    let credits = 0;
    for (const p of paid) {
      gross += p.paidInr;
      refunds += p.refundedInr;
      doer += p.doerCostInr;
      sup += p.supervisorShareInr;
      fees += p.gatewayFeeInr;
      cb += p.chargebackInr;
      credits += p.creditsRedeemedInr;
    }
    const t = report.totals;
    expect(t.grossRevenue).toBe(gross);
    expect(t.refunds).toBe(refunds);
    expect(t.doerCost).toBe(doer);
    expect(t.supervisorShare).toBe(sup);
    expect(t.paymentProcessing).toBe(fees);
    expect(t.grossMargin).toBe(gross - refunds - doer - sup - fees - cb - credits);
    expect(t.netMargin).toBe(t.grossMargin - t.salaries - t.otherOpex);
    expect(report.breakdown.reduce((s, r) => s + r.projects, 0)).toBe(paid.length);
    for (const v of Object.values(t)) expect(Number.isInteger(v)).toBe(true);
  });

  it("pro-rates manual costs for part months (AD-15)", () => {
    db.updateManualPnl({ period: "2026-11", salariesInrMinor: 30_000_00, otherOpexInrMinor: 0 }, FOUNDER().id);
    const half = db.getPnlReport({ from: "2026-11-01", to: "2026-11-15", groupBy: "category" });
    expect(half.totals.salaries).toBe(15_000_00);
  });
});

describe("AD-05 / AD-06 / AD-30 exports (AX-008)", () => {
  it("writes a real XLSX workbook", () => {
    const table: ExportTable = { sheetName: "Test", headers: ["Name", "Amount"], rows: [["=cmd", 12.5], ["Asha", -3]] };
    const bytes = buildXlsx(table);
    expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe("PK");
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain("<v>12.5</v>");
    // Text cells are inline strings, never formulas.
    expect(sheet).not.toContain("<f>");
    expect(buildCsv(table)).toContain("'=cmd");
  });

  it("TDS export is per doer per quarter, doers only, with the full PAN", () => {
    const { table, containsPan } = db.buildExportTable({ type: "tds", from: "2026-04-01", to: "2027-03-31" });
    expect(containsPan).toBe(true);
    expect(table.headers).toEqual(expect.arrayContaining(["PAN", "Quarter", "Section"]));
    const panIdx = table.headers.indexOf("PAN");
    const qIdx = table.headers.indexOf("Quarter");
    const codeIdx = table.headers.indexOf("Doer code");
    expect(table.rows.length).toBeGreaterThan(0);
    const keys = new Set<string>();
    for (const row of table.rows) {
      expect(String(row[panIdx])).toMatch(/^[A-Z]{5}\d{4}[A-Z]$/);
      expect(String(row[qIdx])).toMatch(/^Q[1-4]$/);
      const key = `${row[codeIdx]}|${row[qIdx]}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
    const staffNames = new Set(db.listStaff().map((s) => s.fullName));
    const nameIdx = table.headers.indexOf("Name");
    expect(table.rows.some((r) => staffNames.has(String(r[nameIdx])))).toBe(false);
  });

  it("large ranges come back as a job and poll to a url", () => {
    const res = db.startExportJob({ type: "audit", from: "2025-01-01", to: toIstIsoDate(Date.now()), format: "csv" }, FOUNDER().id);
    expect(res.kind).toBe("job");
    if (res.kind !== "job") return;
    expect(db.pollExportJob(res.exportId).status).toBe("processing");
    const ready = db.pollExportJob(res.exportId);
    expect(ready.status).toBe("ready");
    expect(ready.url).toBeTruthy();
  });
});

describe("AD-04 session expiry", () => {
  it("a 401 tells the session to sign out", async () => {
    const listener = vi.fn();
    const off = onSessionExpired(listener);
    await expect(
      call(GET("/api/v1/admin/overview"), () => {
        throw adminError("Session ended", 401);
      }),
    ).rejects.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });
});

describe("AD-33 / AD-36 request bodies match the DTOs", () => {
  it("blacklist bodies follow AX-005 (phone raw, PAN and bank as proposed raw fields)", () => {
    expect(blacklistBody({ hashType: "phone", rawIdentifier: " +919800000001 ", reason: "Fraud" })).toEqual({ phone: "+919800000001", reason: "Fraud" });
    expect(blacklistBody({ hashType: "pan", rawIdentifier: "abcde1234f", reason: "Fraud" })).toEqual({ pan: "ABCDE1234F", reason: "Fraud" });
    expect(Object.keys(blacklistBody({ hashType: "bank", rawIdentifier: "1234567890", reason: "Fraud" }))).toEqual(["bankAccount", "reason"]);
  });
});

describe("AD-35 adapters accept the ticket shapes", () => {
  it("overview from AX-001 minimum shape does not produce NaN", () => {
    // AX-001 (backend-tickets.md): queues carry oldestAgeMinutes, breaches carry projectCode, alerts carry since.
    const breachedAt = new Date(Date.now() - 45 * 60_000).toISOString();
    const o = adaptOverview({
      projectsByStatus: { awaiting_quote: 4, in_progress: 22 },
      queues: [{ queue: "quote", count: 4, breached: 1, oldestAgeMinutes: 52 }],
      slaBreaches: [{ projectCode: "AX-000188", queue: "quote", breachedAt, escalatedTo: "qqd_lead" }],
      revenue: { todayInrMinor: 9200000, monthInrMinor: 312000000 },
      alerts: [{ severity: "high", type: "held_queue_age", since: breachedAt }],
    } as never);
    expect(o.alerts[0]!.title).toBeTruthy();
    expect(o.queues[0]!.oldestAgeMinutes).toBe(52);
    expect(o.queues[0]!.label).toBeTruthy();
    expect(Number.isFinite(o.slaBreaches[0]!.overByMinutes)).toBe(true);
    expect(o.slaBreaches[0]!.overByMinutes).toBeGreaterThanOrEqual(44);
    expect(Array.isArray(o.alerts)).toBe(true);
  });

  it("config list and history from AX-006 / FND-006", () => {
    // AX-006 GET /admin/config: [{ key, value, version, updatedBy, updatedAt }]
    const list = adaptConfigList([
      { key: "tds", value: { ratePct: 10 }, version: 2, updatedBy: "u1", updatedAt: "2026-12-01T00:00:00Z" },
      { key: "not.a.key", value: 1, version: 1, updatedBy: "u1", updatedAt: "2026-12-01T00:00:00Z" },
    ]);
    expect(list.map((c) => c.key)).toEqual(["tds"]);
    const history = adaptConfigHistory([{ version: 1, value: { ratePct: 10 }, updatedBy: { name: "Founder" }, updatedAt: "2026-11-01T00:00:00Z" }], "tds");
    expect(history[0]!.updatedBy).toBe("Founder");
  });

  it("analytics without retention says so instead of showing zeros (AX-010)", () => {
    const r = adaptAnalytics(
      { brand: "assignx", from: "2026-10-01", to: "2026-12-17" },
      { funnel: [{ step: "Paid", count: 3 }] } as never,
      null,
    );
    expect(r.cohorts).toBeNull();
    expect(r.funnel[0]!.dropOffPct).toBe(0);
    expect(r.bySource).toEqual([]);
  });
});

describe("AD-21 demo analytics honour the date range", () => {
  it("a narrower range never counts more", () => {
    const today = toIstIsoDate(Date.now());
    const wide = db.getAnalyticsReport({ brand: "assignx", from: "2025-01-01", to: today });
    const narrow = db.getAnalyticsReport({ brand: "assignx", from: today, to: today });
    expect(narrow.funnel[0]!.count).toBeLessThanOrEqual(wide.funnel[0]!.count);
    expect(wide.funnel[0]!.count).toBe(allLedgerRows().filter((p) => Date.parse(p.createdAt) >= istDayStartMs("2025-01-01")).length);
  });
});

describe("AD-25 copy", () => {
  it("UI files show no internal codes or spec ids", () => {
    const root = join(process.cwd(), "src/features");
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : extname(p) === ".tsx" ? [p] : [];
      });
    for (const file of walk(root)) {
      const text = readFileSync(file, "utf8");
      // String literals and JSX text only: comments may cite tickets.
      const visible = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      expect(visible, file).not.toMatch(/"[^"]*\b(PII_VIEWED|FR-[A-Z]+-\d+|PRD \d+\.\d+)[^"]*"/);
      expect(visible, file).not.toMatch(/>[^<{]*\b(PII_VIEWED|FR-[A-Z]+-\d+)[^<{]*</);
    }
  });
});
