import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ExternalLink } from "lucide-react";
import { fetchAnalytics } from "@/api/admin";
import { ErrorState, Note, PageHeader, Panel, Segmented } from "@/components/admin/kit";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { DAY, toIstIsoDate } from "@/lib/datetime";
import { safeExternalHref } from "@/lib/safe-url";
import type { AcquisitionSourceRow, BrandKey, FunnelStep, MonthlyCohortRow } from "@/types/domain";

type RangeKey = "30" | "90" | "365";

export default function AnalyticsPage() {
  const [brand, setBrand] = useState<BrandKey>("assignx");
  const [range, setRange] = useState<RangeKey>("90");
  const from = toIstIsoDate(Date.now() - (Number(range) - 1) * DAY);
  const to = toIstIsoDate(Date.now());

  const analyticsQuery = useQuery({
    queryKey: ["admin", "analytics", { brand, from, to }],
    queryFn: () => fetchAnalytics({ brand, from, to }),
  });

  if (analyticsQuery.error) {
    return <ErrorState error={analyticsQuery.error} onRetry={() => void analyticsQuery.refetch()} />;
  }

  const data = analyticsQuery.data;

  const funnelColumns: Column<FunnelStep>[] = [
    { key: "step", header: "Stage", cell: (r) => <span className="font-semibold text-pos-ink">{r.step}</span> },
    { key: "count", header: "Count", align: "right", cell: (r) => <span className="tabular font-semibold">{r.count}</span> },
    { key: "drop", header: "Step drop-off", align: "right", cell: (r) => <span className="tabular text-pos-ink/75">{r.dropOffPct}%</span> },
    {
      key: "median",
      header: "Median time to next",
      align: "right",
      cell: (r) => (
        <span className="tabular text-pos-ink/75">
          {r.medianHoursToNext === null ? "-" : `${r.medianHoursToNext} h`}
        </span>
      ),
    },
  ];

  const cohortColumns: Column<MonthlyCohortRow>[] = [
    { key: "label", header: "Month", cell: (r) => <span className="font-semibold text-pos-ink">{r.label}</span> },
    { key: "acq", header: "Acquired", align: "right", cell: (r) => <span className="tabular">{r.acquired}</span> },
    { key: "conv", header: "Converted", align: "right", cell: (r) => <span className="tabular">{r.converted}</span> },
    { key: "convPct", header: "Conversion %", align: "right", cell: (r) => <span className="tabular font-semibold">{r.conversionPct}%</span> },
    { key: "rep", header: "Repeat active", align: "right", cell: (r) => <span className="tabular">{r.repeatClients}</span> },
    { key: "retPct", header: "Came back %", align: "right", cell: (r) => <span className="tabular font-semibold text-pos-green">{r.retentionPct}%</span> },
  ];

  const sourceColumns: Column<AcquisitionSourceRow>[] = [
    { key: "source", header: "Source", cell: (r) => <span className="font-semibold capitalize text-pos-ink">{r.source.replace(/_/g, " ")}</span> },
    { key: "clients", header: "Clients", align: "right", cell: (r) => <span className="tabular">{r.clients}</span> },
    { key: "converted", header: "Paid", align: "right", cell: (r) => <span className="tabular">{r.converted}</span> },
    { key: "pct", header: "Conversion %", align: "right", cell: (r) => <span className="tabular font-semibold">{r.conversionPct}%</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Growth"
        title="Analytics"
        sub="Funnel, sign-up sources and repeat use. AssignX and Dolancer are always shown apart."
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <Segmented
            aria-label="Date range"
            value={range}
            onChange={setRange}
            options={[
              { value: "30", label: "30 days" },
              { value: "90", label: "90 days" },
              { value: "365", label: "12 months" },
            ]}
          />
          <Segmented
            aria-label="Select brand property"
            tone="sky"
            value={brand}
            onChange={setBrand}
            options={[
              { value: "assignx", label: "AssignX (Clients)" },
              { value: "dolancer", label: "Dolancer (Doers)" },
            ]}
          />
          </div>
        }
      />

      <Note tone="sky">
        Counts only. Project titles, briefs, messages and file names are never used here, and the two brands never share user IDs. Dates are in IST.
      </Note>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <Panel title={`${brand === "assignx" ? "AssignX" : "Dolancer"} funnel`} sub="How many reach each step, how many drop off, and the typical wait to the next step" flush>
          <QueueTable
            rows={data?.funnel}
            columns={funnelColumns}
            rowKey={(r) => r.step}
            loading={analyticsQuery.isLoading}
            caption="Brand conversion funnel"
            empty={{ title: "No funnel events in range" }}
          />
        </Panel>

        <Panel title="Funnel chart" sub="People at each step">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.funnel ?? []} layout="vertical" margin={{ left: 24, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,130,145,0.22)" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "rgb(var(--pos-ink) / 0.65)" }} />
                <YAxis type="category" dataKey="step" width={130} tick={{ fontSize: 11, fill: "rgb(var(--pos-ink) / 0.72)" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgb(var(--pos-surface))",
                    borderColor: "rgb(var(--pos-line))",
                    borderRadius: 12,
                    color: "rgb(var(--pos-ink))",
                  }}
                />
                <Bar dataKey="count" name="Count" fill={brand === "assignx" ? "#2F8AE0" : "#5FE88A"} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel
        title={brand === "assignx" ? "New clients by month" : "New doers by month"}
        sub={brand === "assignx" ? "Paid at least once, and came back for a second paid task" : "Finished a first task, and came back for another"}
        flush
      >
        {data && data.cohorts === null ? (
          <p className="px-5 py-4 text-sm text-pos-ink/70">Monthly repeat numbers aren't available from the server yet.</p>
        ) : (
          <QueueTable
            rows={data?.cohorts ?? undefined}
            columns={cohortColumns}
            rowKey={(r) => r.month}
            loading={analyticsQuery.isLoading}
            caption="New sign-ups by month"
            empty={{ title: "No sign-ups in this range" }}
          />
        )}
      </Panel>

      {brand === "assignx" ? (
        <Panel title="Where clients came from" sub="Clients who sent a task in this range, by sign-up source" flush>
          <QueueTable
            rows={data?.bySource}
            columns={sourceColumns}
            rowKey={(r) => r.source}
            loading={analyticsQuery.isLoading}
            caption="Clients by source"
            empty={{ title: "No source data in this range" }}
          />
        </Panel>
      ) : null}

      {(data?.externalDashboards ?? []).length > 0 ? (
      <Panel title="Other analytics" sub="Opens in a new tab. Session recordings are never shown inside AdminX.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(data?.externalDashboards ?? []).map((ext) => {
            const safeUrl = safeExternalHref(ext.url);
            return (
              <div key={ext.label} className="flex items-center justify-between gap-4 rounded-[12px] border border-pos-line bg-pos-muted/40 p-4">
                <div>
                  <p className="font-semibold text-pos-ink">{ext.label}</p>
                  <p className="mt-0.5 text-xs text-pos-ink/60">{ext.description}</p>
                </div>
                {safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-pos-ink px-3.5 py-2 text-xs font-medium text-pos-surface"
                  >
                    Open <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </div>
            );
          })}
        </div>
      </Panel>
      ) : null}
    </div>
  );
}
