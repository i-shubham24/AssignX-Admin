import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { fetchManualPnlEntries, fetchPnlReport, updateManualPnl } from "@/api/admin";
import { ErrorState, Money, Note, PageHeader, Panel, Segmented, StatTile } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { DAY, fyQuarterRange, getMonthKey, toIstIsoDate } from "@/lib/datetime";
import { env } from "@/lib/env";
import { formatInr, formatInrShort, marginPctValue, minorToMajorString, parseMajorToMinor } from "@/lib/money";
import { toUserError } from "@/lib/user-error";
import { useOperator, useSession } from "@/providers/session";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import type { PnlBreakdownRow, PnlGroupBy, PnlPreset } from "@/types/domain";

function currentFyQuarter(nowMs: number): { fyStartYear: number; quarter: 1 | 2 | 3 | 4 } {
  const iso = toIstIsoDate(nowMs);
  const year = Number.parseInt(iso.slice(0, 4), 10);
  const month = Number.parseInt(iso.slice(5, 7), 10);
  const fyStartYear = month >= 4 ? year : year - 1;
  const quarter = (month >= 4 && month <= 6 ? 1 : month >= 7 && month <= 9 ? 2 : month >= 10 ? 3 : 4) as 1 | 2 | 3 | 4;
  return { fyStartYear, quarter };
}

/** Period presets. Quarters are Indian financial-year quarters (Q1 is April to June). */
function presetDates(preset: PnlPreset): { from: string; to: string } {
  const now = Date.now();
  const to = toIstIsoDate(now);
  const { fyStartYear, quarter } = currentFyQuarter(now);
  if (preset === "month") {
    return { from: `${to.slice(0, 7)}-01`, to };
  }
  if (preset === "quarter") {
    return { from: fyQuarterRange(fyStartYear, quarter).from, to };
  }
  if (preset === "lastQuarter") {
    const prev = quarter === 1 ? { y: fyStartYear - 1, q: 4 as const } : { y: fyStartYear, q: (quarter - 1) as 1 | 2 | 3 };
    return fyQuarterRange(prev.y, prev.q);
  }
  if (preset === "fy") {
    return { from: `${fyStartYear}-04-01`, to };
  }
  return { from: toIstIsoDate(now - 90 * DAY), to };
}

/** AX-002's manual-entries body has no reason yet (asked), so only the demo store keeps one. */
const REASON_SAVED = env.demoMode;

export default function PnlPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();

  const initial = presetDates("quarter");
  const [preset, setPreset] = useState<PnlPreset>("quarter");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [groupBy, setGroupBy] = useState<PnlGroupBy>("category");

  const [costPeriod, setCostPeriod] = useState(() => getMonthKey(Date.now()));
  const [salariesInput, setSalariesInput] = useState("185000");
  const [opexInput, setOpexInput] = useState("42000");
  const [costReason, setCostReason] = useState("");
  const [costError, setCostError] = useState<string | null>(null);
  const [confirmCostOpen, setConfirmCostOpen] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);

  const invalidDateRange = Boolean(from && to && from > to);

  const pnlQuery = useQuery({
    queryKey: ["admin", "pnl", { from, to, groupBy }],
    queryFn: () => fetchPnlReport({ from, to, groupBy }),
    enabled: !invalidDateRange,
  });

  const manualEntriesQuery = useQuery({
    queryKey: ["admin", "pnl", "manual"],
    queryFn: fetchManualPnlEntries,
  });

  const saveCostsMutation = useMutation({
    mutationFn: () => {
      const salaries = parseMajorToMinor(salariesInput);
      const opex = parseMajorToMinor(opexInput);
      if (salaries === null || opex === null || salaries < 0 || opex < 0) {
        throw new Error("Enter valid non-negative INR amounts.");
      }
      return updateManualPnl(
        {
          period: costPeriod,
          salariesInrMinor: salaries,
          otherOpexInrMinor: opex,
          ...(REASON_SAVED ? { reason: costReason.trim() } : {}),
        },
        operator.id,
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "pnl"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      setCostError(null);
      setCostReason("");
      setConfirmCostOpen(false);
      toast.success(`Saved salaries and opex for ${costPeriod}.`);
    },
    onError: (err) => {
      setConfirmCostOpen(false);
      setCostError(toUserError(err, "Could not update manual operating costs."));
    },
  });

  const handleCostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const salaries = parseMajorToMinor(salariesInput);
    const opex = parseMajorToMinor(opexInput);
    if (salaries === null || opex === null || salaries < 0 || opex < 0) {
      setCostError("Enter valid non-negative INR amounts.");
      return;
    }
    if (REASON_SAVED && costReason.trim().length < 3) {
      setCostError("Enter a short audit reason (at least 3 characters).");
      return;
    }
    setCostError(null);
    setConfirmCostOpen(true);
  };

  const confirmAndSaveCosts = () => {
    if (needsStepUpReauth()) {
      setConfirmCostOpen(false);
      setReauthOpen(true);
      return;
    }
    saveCostsMutation.mutate();
  };

  const onPresetChange = (next: PnlPreset) => {
    setPreset(next);
    if (next !== "custom") {
      const dates = presetDates(next);
      setFrom(dates.from);
      setTo(dates.to);
    }
  };

  const data = pnlQuery.data;
  const showCurrencyBreakdown = (data?.currenciesPresent.length ?? 0) > 1;

  const breakdownTabs: { value: PnlGroupBy; label: string }[] = [
    { value: "category", label: "Category" },
    { value: "supervisor", label: "Supervisor" },
    ...(showCurrencyBreakdown ? [{ value: "currency" as const, label: "Currency" }] : []),
    { value: "urgency", label: "Urgency tier" },
    { value: "doerLevel", label: "Margin by doer level" },
    { value: "acquisitionSource", label: "Acquisition source" },
  ];

  const statementRows = useMemo(() => {
    if (!data) return [];
    const t = data.totals;
    return [
      { key: "grossRevenue", label: "Gross revenue (captured INR)", amount: t.grossRevenue, bold: false, subtract: false },
      { key: "refunds", label: "Refunds", amount: t.refunds, bold: false, subtract: true },
      { key: "netRevenue", label: "Net revenue", amount: t.netRevenue, bold: true, subtract: false },
      { key: "doerCost", label: "Doer cost (gross payouts before TDS)", amount: t.doerCost, bold: false, subtract: true },
      { key: "supervisorShare", label: "Supervisor share (33% project payouts)", amount: t.supervisorShare, bold: false, subtract: true },
      { key: "paymentProcessing", label: "Payment processing (Razorpay + RazorpayX)", amount: t.paymentProcessing, bold: false, subtract: true },
      { key: "chargebacks", label: "Chargebacks", amount: t.chargebacks, bold: false, subtract: true },
      { key: "creditsRedeemed", label: "Credits redeemed", amount: t.creditsRedeemed, bold: false, subtract: true },
      { key: "grossMargin", label: "Gross margin", amount: t.grossMargin, bold: true, subtract: false },
      { key: "salaries", label: "Salaries (QQD, Support, fixed staff, manual)", amount: t.salaries, bold: false, subtract: true },
      { key: "otherOpex", label: "Other operating costs (manual)", amount: t.otherOpex, bold: false, subtract: true },
      { key: "netMargin", label: "Net margin", amount: t.netMargin, bold: true, subtract: false },
    ];
  }, [data]);

  const breakdownColumns: Column<PnlBreakdownRow>[] = [
    { key: "label", header: "Segment", sort: (r) => r.label, cell: (r) => <span className="font-semibold text-pos-ink">{r.label}</span> },
    { key: "projects", header: "Projects", align: "right", sort: (r) => r.projects, cell: (r) => <span className="tabular">{r.projects}</span> },
    { key: "gross", header: "Gross revenue", align: "right", sort: (r) => r.grossRevenue, cell: (r) => <Money amount={r.grossRevenue} /> },
    { key: "doerCost", header: "Doer cost", align: "right", sort: (r) => r.doerCost, cell: (r) => <Money amount={r.doerCost} /> },
    { key: "supShare", header: "Supervisor share", align: "right", sort: (r) => r.supervisorShare, cell: (r) => <Money amount={r.supervisorShare} /> },
    { key: "margin", header: "Margin", align: "right", sort: (r) => r.grossMargin, cell: (r) => <Money amount={r.grossMargin} className={r.grossMargin >= 0 ? "text-pos-green" : "text-danger-ink"} /> },
    { key: "marginPct", header: "Margin %", align: "right", sort: (r) => r.marginPct, cell: (r) => <span className="tabular font-semibold">{r.marginPct.toFixed(1)}%</span> },
    // PRD 12.2: the supervisor view also shows delivery performance.
    ...(groupBy === "supervisor"
      ? ([
          {
            key: "onTime",
            header: "On time",
            align: "right",
            sort: (r) => r.onTimePct ?? -1,
            cell: (r) => <span className="tabular">{r.onTimePct == null ? "No data" : `${r.onTimePct.toFixed(0)}%`}</span>,
          },
          {
            key: "rating",
            header: "Avg rating",
            align: "right",
            sort: (r) => r.avgRating ?? -1,
            cell: (r) => <span className="tabular">{r.avgRating == null ? "No data" : r.avgRating.toFixed(1)}</span>,
          },
        ] satisfies Column<PnlBreakdownRow>[])
      : []),
  ];

  const trendChartData = (data?.monthlyTrend ?? []).map((m) => ({
    name: m.label,
    netRevenue: Math.round(m.netRevenue / 100),
    grossMargin: Math.round(m.grossMargin / 100),
    netMargin: Math.round(m.netMargin / 100),
  }));

  const categoryChartData = (data?.categoryMarginSeries ?? []).map((c) => ({
    name: c.label,
    marginPct: c.marginPct,
  }));

  if (pnlQuery.error) {
    return <ErrorState error={pnlQuery.error} onRetry={() => void pnlQuery.refetch()} />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Company financials"
        title="Profit and loss"
        sub="Revenue, costs and margin for any period, with breakdowns by category, supervisor, urgency, doer level and source."
        actions={
          <Segmented
            aria-label="Period preset"
            tone="sky"
            value={preset}
            onChange={onPresetChange}
            options={[
              { value: "month", label: "This month" },
              { value: "quarter", label: `This quarter (Q${currentFyQuarter(Date.now()).quarter})` },
              { value: "lastQuarter", label: "Last quarter" },
              { value: "fy", label: "This financial year" },
              { value: "custom", label: "Custom" },
            ]}
          />
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-pos-line bg-pos-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-medium text-pos-ink/70">Period range:</span>
          <Input
            type="date"
            aria-label="Period from"
            value={from}
            onChange={(e) => {
              setPreset("custom");
              setFrom(e.target.value);
            }}
            className="w-40"
          />
          <span className="text-pos-ink/50">to</span>
          <Input
            type="date"
            aria-label="Period to"
            value={to}
            onChange={(e) => {
              setPreset("custom");
              setTo(e.target.value);
            }}
            className="w-40"
          />
          {invalidDateRange ? (
            <span role="alert" className="text-xs font-medium text-danger-ink">
              Start date must be on or before end date.
            </span>
          ) : null}
        </div>
        <span className="text-xs text-pos-ink/60">Reporting currency: INR only</span>
      </div>

      <Note tone="sky">
        <strong>Notes:</strong> Each quote is split 33% supervisor, 33% doer pool and 34% AssignX. This replaces the PRD's per-level doer cut and salaried supervisors. Salaries cover QQD, Support and other fixed staff. A part month gets the matching share of that month's salaries and costs. The currency view appears once more than one currency is in use.
      </Note>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Net revenue"
          tone="ink"
          loading={pnlQuery.isLoading}
          value={data ? formatInrShort(data.totals.netRevenue) : "0"}
          foot={data ? `Gross: ${formatInr(data.totals.grossRevenue)}` : undefined}
        />
        <StatTile
          label="Gross margin"
          tone="sky"
          loading={pnlQuery.isLoading}
          value={data ? formatInrShort(data.totals.grossMargin) : "0"}
          foot={data ? `${marginPctValue(data.totals.grossMargin, data.totals.netRevenue).toFixed(1)}% of net revenue` : undefined}
        />
        <StatTile
          label="Supervisor + Doer payouts"
          tone="plain"
          loading={pnlQuery.isLoading}
          value={data ? formatInrShort(data.totals.doerCost + data.totals.supervisorShare) : "0"}
          foot="33% Doer pool + 33% Supervisor"
        />
        <StatTile
          label="Net margin"
          tone="mint"
          loading={pnlQuery.isLoading}
          value={data ? formatInrShort(data.totals.netMargin) : "0"}
          foot={data ? `After ${formatInr(data.totals.salaries + data.totals.otherOpex)} fixed costs` : undefined}
        />
      </div>

      {/* Statement + Manual Fixed Costs Form */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Panel title="Profit and loss statement" sub="In rupees, from the same records as the project ledger" flush>
          {pnlQuery.isLoading ? (
            <div className="p-5"><div className="skeleton h-64 w-full" /></div>
          ) : (
            <div className="overflow-x-auto px-4 pb-4 pt-2">
              <table className="pos-table w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className="px-4 py-2.5 text-left">Line item</th>
                    <th className="px-4 py-2.5 text-right">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pos-line/70">
                  {statementRows.map((row) => (
                    <tr key={row.key} className={row.bold ? "bg-pos-tint/50 font-semibold" : ""}>
                      <td className="px-4 py-2.5 text-pos-ink">{row.label}</td>
                      <td className="px-4 py-2.5 text-right tabular">
                        {row.subtract && row.amount > 0 ? "- " : ""}
                        <Money amount={row.amount} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="Fixed staff salaries and operating costs"
          sub="Entered by hand each month until payroll is connected. Every save is in the audit log."
        >
          <form onSubmit={handleCostSubmit} className="space-y-4">
            <Field label="Month (YYYY-MM)" required>
              {() => (
                <Select
                  aria-label="Select month"
                  value={costPeriod}
                  onChange={(m) => {
                    setCostPeriod(m);
                    const existing = (manualEntriesQuery.data ?? []).find((x) => x.period === m);
                    if (existing) {
                      setSalariesInput(minorToMajorString(existing.salariesInrMinor));
                      setOpexInput(minorToMajorString(existing.otherOpexInrMinor));
                    }
                  }}
                  options={
                    (manualEntriesQuery.data ?? []).length > 0
                      ? (manualEntriesQuery.data ?? []).map((e) => ({ value: e.period, label: e.period }))
                      : [{ value: costPeriod, label: costPeriod }]
                  }
                />
              )}
            </Field>
            <Field label="Salaries (INR)" hint="QQD, Support, and fixed staff only (supervisors are in 33% share)." required>
              {({ id }) => (
                <Input id={id} value={salariesInput} onChange={(e) => setSalariesInput(e.target.value)} className="tabular" />
              )}
            </Field>
            <Field label="Other operating costs (INR)" required>
              {({ id }) => (
                <Input id={id} value={opexInput} onChange={(e) => setOpexInput(e.target.value)} className="tabular" />
              )}
            </Field>
            {REASON_SAVED ? (
              <Field label="Why are you changing this?" required error={costError}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    required
                    placeholder="Shown in the audit log"
                    value={costReason}
                    onChange={(e) => setCostReason(e.target.value)}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                  />
                )}
              </Field>
            ) : costError ? (
              <p role="alert" className="text-xs font-medium text-danger-ink">
                {costError}
              </p>
            ) : null}
            <Button type="submit" variant="primary" loading={saveCostsMutation.isPending}>
              <Save className="h-4 w-4" /> Save monthly costs
            </Button>
          </form>
        </Panel>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Margin trend by month" sub="Net revenue vs gross and net margin (INR)">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,130,145,0.22)" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "rgb(var(--pos-ink) / 0.65)" }} />
                <YAxis tick={{ fontSize: 12, fill: "rgb(var(--pos-ink) / 0.65)" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgb(var(--pos-surface))",
                    borderColor: "rgb(var(--pos-line))",
                    borderRadius: 12,
                    color: "rgb(var(--pos-ink))",
                  }}
                />
                <Area type="monotone" dataKey="netRevenue" name="Net revenue (INR)" stroke="#52B0F8" strokeWidth={2} fill="#52B0F8" fillOpacity={0.18} />
                <Area type="monotone" dataKey="grossMargin" name="Gross margin (INR)" stroke="#5FE88A" strokeWidth={2} fill="#5FE88A" fillOpacity={0.28} />
                <Area type="monotone" dataKey="netMargin" name="Net margin (INR)" stroke="rgb(var(--pos-ink))" strokeWidth={2} fill="rgb(var(--pos-ink))" fillOpacity={0.14} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Margin % by category" sub="Gross margin percentage per discipline">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,130,145,0.22)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "rgb(var(--pos-ink) / 0.65)" }} interval={0} angle={-12} textAnchor="end" height={48} />
                <YAxis tick={{ fontSize: 12, fill: "rgb(var(--pos-ink) / 0.65)" }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgb(var(--pos-surface))",
                    borderColor: "rgb(var(--pos-line))",
                    borderRadius: 12,
                    color: "rgb(var(--pos-ink))",
                  }}
                />
                <Bar dataKey="marginPct" name="Margin %" fill="#2F8AE0" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Breakdown Tabs */}
      <Panel
        title="P&L Breakdown"
        sub="Switch dimension to inspect margin performance"
        actions={
          <Segmented
            aria-label="Breakdown dimension"
            value={groupBy}
            onChange={setGroupBy}
            options={breakdownTabs}
          />
        }
        flush
      >
        <QueueTable
          rows={data?.breakdown}
          columns={breakdownColumns}
          rowKey={(r) => r.key}
          loading={pnlQuery.isLoading}
          caption="Profit and loss breakdown table"
          empty={{ title: "No captured projects in this period" }}
        />
      </Panel>
      <Dialog open={confirmCostOpen} onOpenChange={setConfirmCostOpen}>
        <DialogContent
          title={`Confirm fixed costs for ${costPeriod}`}
          description="This changes net margin for that month and is recorded in the audit log."
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmCostOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={confirmAndSaveCosts} loading={saveCostsMutation.isPending}>
                Confirm and save
              </Button>
            </>
          }
        >
          <p className="text-sm text-pos-ink/80">
            Recording INR {salariesInput || "0"} in fixed staff salaries and INR {opexInput || "0"} in operating costs for{" "}
            <strong>{costPeriod}</strong>.
          </p>
        </DialogContent>
      </Dialog>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel={`save salaries and costs for ${costPeriod}`}
        onVerified={() => saveCostsMutation.mutate()}
      />
    </div>
  );
}
