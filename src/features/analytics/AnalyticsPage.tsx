import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ExternalLink } from "lucide-react";
import { fetchAnalytics } from "@/api/admin";
import { ErrorState, Note, PageHeader, Panel, Segmented } from "@/components/admin/kit";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { DAY, toIstIsoDate } from "@/lib/datetime";
import { safeExternalHref } from "@/lib/safe-url";
import type { BrandKey, FunnelStep, MonthlyCohortRow } from "@/types/domain";

export default function AnalyticsPage() {
  const [brand, setBrand] = useState<BrandKey>("assignx");
  const from = toIstIsoDate(Date.now() - 90 * DAY);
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
          {r.medianHoursToNext === null ? "Terminal" : `${r.medianHoursToNext} h`}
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
    { key: "retPct", header: "Retention %", align: "right", cell: (r) => <span className="tabular font-semibold text-pos-green">{r.retentionPct}%</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Brand-isolated server funnels and retention"
        title="Analytics"
        sub="AssignX and Dolancer stay strictly separated with zero combined user identifiers, no brief text, and no embedded session recordings."
        actions={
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
        }
      />

      <Note tone="sky">
        Privacy isolation: no project descriptions, titles, chat messages, or filenames are collected or shown in analytics. AssignX and Dolancer metrics never share identifiers.
      </Note>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <Panel title={`${brand === "assignx" ? "AssignX" : "Dolancer"} funnel`} sub="Step counts, drop-off %, and median progression time" flush>
          <QueueTable
            rows={data?.funnel}
            columns={funnelColumns}
            rowKey={(r) => r.step}
            loading={analyticsQuery.isLoading}
            caption="Brand conversion funnel"
            empty={{ title: "No funnel events in range" }}
          />
        </Panel>

        <Panel title="Funnel volume chart" sub="Counts across stages">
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

      <Panel title="Acquisition, conversion, and retention by month" flush>
        <QueueTable
          rows={data?.cohorts}
          columns={cohortColumns}
          rowKey={(r) => r.month}
          loading={analyticsQuery.isLoading}
          caption="Monthly cohorts"
          empty={{ title: "No cohort rows in range" }}
        />
      </Panel>

      <Panel title="External analytics properties" sub="Links out to third-party analytics dashboards (session recordings are never embedded in AdminX)">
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
    </div>
  );
}
