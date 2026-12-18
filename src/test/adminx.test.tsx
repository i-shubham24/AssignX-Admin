import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import * as adminApi from "@/api/admin";
import * as db from "@/demo/db";
import AuditLogPage from "@/features/audit/AuditLogPage";
import BansPage from "@/features/bans/BansPage";
import ConfigPage from "@/features/config/ConfigPage";
import RolesPage from "@/features/roles/RolesPage";
import { CommandPalette } from "@/features/shell/CommandPalette";
import { computeCumulativeTds, revenueSplit } from "@/lib/margin";
import { formatInr, parseMajorToMinor, percentOf, sumMinor } from "@/lib/money";
import { SessionContext, type SessionContextValue } from "@/providers/session";
import type { AdminConsoleRole, AdminOperator } from "@/types/domain";

function makeSessionValue(role: AdminConsoleRole, locked = false): SessionContextValue {
  const operator: AdminOperator = db.findDemoOperatorByRole(role);
  return {
    operator,
    loading: false,
    locked,
    lastReauthAt: Date.now(),
    signInDemo: async () => {},
    hydrateRestSession: async () => operator,
    lockSession: () => {},
    unlockSession: async () => ({ ok: true }),
    verifyStepUp: async () => ({ ok: true }),
    markReauthenticated: () => {},
    needsStepUpReauth: () => false,
    signOut: () => {},
  };
}

function renderWithProviders(ui: React.ReactElement, role: AdminConsoleRole = "FOUNDER", locked = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={makeSessionValue(role, locked)}>
        <MemoryRouter>{ui}</MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

describe("AdminX core security, money, and workflow guarantees", () => {
  it("only FOUNDER can see appoint/revoke controls for QQD and ADMIN (UI + API layer)", async () => {
    // 1. Store/API layer rejects ADMIN appointing or revoking QQD/ADMIN with 403
    const adminOp = db.findDemoOperatorByRole("ADMIN");
    expect(() =>
      db.mutateRole(
        {
          action: "appoint",
          email: "new.qqd@assignx.internal",
          fullName: "Test QQD",
          phoneE164: "+919899990001",
          role: "QQD",
          reason: "Unauthorized test",
        },
        adminOp.id,
      ),
    ).toThrow(/founder/i);

    expect(() =>
      db.mutateRole(
        {
          action: "revoke",
          email: "meera.k@assignx.internal",
          role: "QQD",
          reason: "Unauthorized revoke test",
        },
        adminOp.id,
      ),
    ).toThrow(/founder/i);

    // 2. ADMIN UI hides Revoke buttons on QQD/ADMIN rows and excludes QQD/ADMIN from Appoint dropdown
    const { unmount } = renderWithProviders(<RolesPage />, "ADMIN");
    await screen.findByText("Meera Krishnan");

    const meeraRow = screen.getByText("Meera Krishnan").closest("tr")!;
    expect(within(meeraRow).queryByRole("button", { name: /revoke/i })).not.toBeInTheDocument();
    expect(within(meeraRow).getByText(/founder only/i)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /appoint staff/i }));
    const roleSelect = screen.getByRole("combobox", { name: /staff role/i });
    await user.click(roleSelect);
    expect(screen.queryByRole("option", { name: /QQD/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^Admin$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Supervisor/i })).toBeInTheDocument();

    unmount();

    // 3. FOUNDER UI sees Revoke for QQD and sees QQD/ADMIN in Appoint dropdown
    renderWithProviders(<RolesPage />, "FOUNDER");
    await screen.findByText("Meera Krishnan");
    const founderMeeraRow = screen.getByText("Meera Krishnan").closest("tr")!;
    expect(within(founderMeeraRow).getByRole("button", { name: /revoke/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /appoint staff/i }));
    await user.click(screen.getByRole("combobox", { name: /staff role/i }));
    expect(screen.getByRole("option", { name: /QQD/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^Admin$/i })).toBeInTheDocument();
  });

  it("exposes no edit or delete in the audit API layer or UI", async () => {
    const apiExportNames = Object.keys(adminApi).filter((k) => /audit/i.test(k));
    expect(apiExportNames).toEqual(["fetchAuditLogs"]);

    const dbExportNames = Object.keys(db).filter((k) => /audit/i.test(k));
    expect(dbExportNames).toEqual(["listAuditLogs"]);

    renderWithProviders(<AuditLogPage />, "FOUNDER");
    await screen.findByRole("heading", { name: /^Audit log$/i });
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /inspect/i }).length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  it("P&L lines add up mathematically with 33/33/34 split and manual opex", () => {
    const report = db.getPnlReport({
      from: "2026-09-01",
      to: "2026-12-31",
      groupBy: "category",
    });
    const t = report.totals;
    expect(t.netRevenue).toBe(t.grossRevenue - t.refunds);
    expect(t.grossMargin).toBe(
      t.netRevenue - t.doerCost - t.supervisorShare - t.paymentProcessing - t.chargebacks - t.creditsRedeemed,
    );
    expect(t.netMargin).toBe(t.grossMargin - t.salaries - t.otherOpex);

    // Breakdown grossRevenue and grossMargin sum exactly to period totals
    const sumBreakdownGross = report.breakdown.reduce((s, r) => s + r.grossRevenue, 0);
    const sumBreakdownMargin = report.breakdown.reduce((s, r) => s + r.grossMargin, 0);
    expect(sumBreakdownGross).toBe(t.grossRevenue);
    expect(sumBreakdownMargin).toBe(t.grossMargin);
    expect(t.supervisorShare).toBeGreaterThan(0);
  });

  it("doer removal shows outstanding cleared balance before confirm and queues payout on confirm", async () => {
    // 1. Store verification: R-1001 has cleared balance > 0
    const people = db.listPeople({ q: "R-1001" });
    const doer = people.items[0]!;
    const expectedBalance = doer.doerProfile!.balanceAvailableInr;
    expect(expectedBalance).toBeGreaterThan(0);

    // 2. UI flow shows balance before confirm and queued payout banner after
    renderWithProviders(<BansPage />, "ADMIN");
    await screen.findByText(doer.fullName);

    const row = screen.getByText(doer.fullName).closest("tr")!;
    const user = userEvent.setup();
    await user.click(within(row).getByRole("button", { name: /^remove$/i }));

    expect(screen.getByText(/Outstanding cleared balance to be paid out/i)).toBeInTheDocument();
    expect(screen.getAllByText(formatInr(expectedBalance)).length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText(/reason/i), "Policy violation confirmed by supervisor");
    await user.click(screen.getByRole("button", { name: /confirm remove/i }));

    await screen.findByText(/removed\./i, { selector: "strong" });
    expect(screen.getByText(/removed\./i, { selector: "strong" }).parentElement).toHaveTextContent(
      formatInr(expectedBalance),
    );
    expect(db.listBlacklist().some((b) => b.linkedUserId === doer.id)).toBe(true);
  });

  it("keeps money strictly in integer minor units (no floats) and applies 194J Rs 50,000 cumulative TDS", () => {
    const parsed = parseMajorToMinor("19.99");
    expect(parsed).toBe(1999);
    expect(Number.isInteger(parsed)).toBe(true);

    const split = revenueSplit(30_000_00); // Rs 30,000
    expect(split.supervisor).toBe(9_900_00);
    expect(split.doerPool).toBe(9_900_00);
    expect(split.platform).toBe(10_200_00);
    expect(split.supervisor + split.doerPool + split.platform).toBe(30_000_00);

    expect(sumMinor([100, "200", 300])).toBe(600);
    expect(percentOf(10005, 10)).toBe(1000);
    expect(formatInr(24_000_00)).toBe("\u20B924,000");

    // TDS: crossing Rs 50,000 threshold mid-year triggers 10% on cumulative FY total
    const below = computeCumulativeTds(20_000_00, 25_000_00, 0);
    expect(below.tdsPaise).toBe(0);
    expect(below.netPaise).toBe(20_000_00);

    const crossing = computeCumulativeTds(10_000_00, 45_000_00, 0); // cumulative Rs 55,000 -> 10% = Rs 5,500
    expect(crossing.thresholdCrossed).toBe(true);
    expect(crossing.tdsPaise).toBe(5_500_00);
    expect(crossing.netPaise).toBe(4_500_00);

    const after = computeCumulativeTds(10_000_00, 55_000_00, 5_500_00); // next Rs 10,000 -> 10% = Rs 1,000
    expect(after.tdsPaise).toBe(1_000_00);
    expect(after.netPaise).toBe(9_000_00);
  });

  it("contains zero em dashes or the word escrow across all AdminX source files", () => {
    const srcRoot = join(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if ([".ts", ".tsx", ".css"].includes(extname(entry)) && !full.includes(".test.")) {
          files.push(full);
        }
      }
    };
    walk(srcRoot);

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content, `${file} must not contain "escrow"`).not.toMatch(/escrow/i);
      expect(content, `${file} must not contain em dash`).not.toContain("\u2014");
    }
  });

  it("switches across every ConfigPage tab without stale draft crashes", async () => {
    renderWithProviders(<ConfigPage />, "FOUNDER");
    await screen.findByText(/33% Supervisor, 33% Doer pool/i);

    const user = userEvent.setup();
    // One tab per FND-006 config key (src/lib/config-keys.ts).
    const tabs = [
      "Rate reference",
      "Doer levels",
      "Demotion",
      "Categories",
      "Credit cap",
      "Client referral",
      "Doer referral",
      "Urgency",
      "Queue targets",
      "TDS",
      "Reserve",
      "Doer limit",
      "Offer expiry",
      "Revisions",
      "Flags",
      "Uploads",
      "Currencies",
      "Revenue split",
    ];
    for (const label of tabs) {
      await user.click(screen.getByRole("tab", { name: label }));
    }
    expect(await screen.findByText(/33% Supervisor, 33% Doer pool/i)).toBeInTheDocument();
  });

  it("neutralizes CSV formula injection and preserves negative decimals in exports", () => {
    expect(db.escapeCsv("=HYPERLINK(\"http://evil\",\"x\")")).toBe('"\'=HYPERLINK(""http://evil"",""x"")"');
    expect(db.escapeCsv("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(db.escapeCsv("@cmd")).toBe("'@cmd");
    expect(db.escapeCsv("-cmd")).toBe("'-cmd");
    expect(db.escapeCsv("-1250.50")).toBe("-1250.50");
  });

  it("blocks CommandPalette when session is locked and prevents self-revocation in RolesPage", async () => {
    renderWithProviders(<CommandPalette />, "FOUNDER", true);
    const user = userEvent.setup();
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("dialog", { name: /quick navigation/i })).not.toBeInTheDocument();

    const founder = db.findDemoOperatorByRole("FOUNDER");
    renderWithProviders(<RolesPage />, "FOUNDER");
    await screen.findByText(founder.fullName);
    const selfRow = screen.getByText(founder.fullName).closest("tr")!;
    expect(within(selfRow).queryByRole("button", { name: /revoke/i })).not.toBeInTheDocument();
    expect(within(selfRow).getByText(/current session/i)).toBeInTheDocument();
  });
});
