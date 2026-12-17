import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlarmClock,
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  Clock,
  FileWarning,
  ShieldAlert,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { fetchOverview } from "@/api/admin";
import { SynTaxDonut } from "@/components/admin/charts";
import { ErrorState, Note, PageHeader, Panel, StatTile } from "@/components/admin/kit";
import { Code, Pill, StatusPill } from "@/components/admin/pills";
import { PixelField } from "@/components/admin/primitives";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { DEADLINE_QUEUES, PROJECT_STATUS_META, PROJECT_STATUS_ORDER, QUEUE_META } from "@/lib/config";
import { formatIstDayHeading, formatRelative, formatSpan, MINUTE } from "@/lib/datetime";
import { formatInrShort } from "@/lib/money";
import type { LiveAlertItem, QueueHealthRow, SlaBreachItem } from "@/types/domain";

export default function OverviewPage() {
  const navigate = useNavigate();
  const [radarOpen, setRadarOpen] = useState(true);
  const [selectedAlert, setSelectedAlert] = useState<LiveAlertItem | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: fetchOverview,
    // A live picture: refresh every minute while the tab is visible.
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  if (overviewQuery.error) {
    return <ErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />;
  }

  const data = overviewQuery.data;
  const totalBreached = data ? data.queues.reduce((s, q) => s + q.breached, 0) : 0;
  const topBreach = data?.slaBreaches[0];
  const topStalled = data?.stalledProjects[0];

  const statusDonut = data
    ? PROJECT_STATUS_ORDER.map((s) => ({
        key: s,
        label: PROJECT_STATUS_META[s].label,
        value: data.projectsByStatus[s],
      }))
    : [];

  const queueColumns: Column<QueueHealthRow>[] = [
    {
      key: "queue",
      header: "Queue",
      sort: (r) => r.label,
      cell: (r) => <span className="font-semibold text-pos-ink">{r.label}</span>,
    },
    {
      key: "count",
      header: "Items",
      align: "right",
      sort: (r) => r.count,
      cell: (r) => <span className="tabular font-semibold text-pos-ink">{r.count}</span>,
    },
    {
      key: "breached",
      header: "Breached",
      align: "right",
      sort: (r) => r.breached,
      cell: (r) => (
        <Pill tone={r.breached > 0 ? "danger" : "success"}>
          {r.breached > 0 ? `${r.breached} late` : "On time"}
        </Pill>
      ),
    },
    {
      key: "oldest",
      header: "Oldest item age",
      align: "right",
      sort: (r) => r.oldestAgeMinutes,
      cell: (r) => <span className="tabular text-pos-ink/75">{formatSpan(r.oldestAgeMinutes * MINUTE)}</span>,
    },
    {
      key: "target",
      header: "Time target",
      align: "right",
      sort: (r) => r.slaTargetMinutes,
      cell: (r) => (
        <span className="tabular text-pos-ink/60">
          {DEADLINE_QUEUES.has(r.queue)
            ? "Project deadline"
            : Number.isFinite(r.slaTargetMinutes) && r.slaTargetMinutes > 0
              ? formatSpan(r.slaTargetMinutes * MINUTE)
              : "Not set"}
        </span>
      ),
    },
  ];

  const breachColumns: Column<SlaBreachItem>[] = [
    {
      key: "code",
      header: "Project",
      sort: (r) => r.projectCode,
      cell: (r) => (
        <div>
          <Code className="font-semibold text-pos-ink">{r.projectCode}</Code>
          <p className="max-w-[240px] truncate text-xs text-pos-ink/60">{r.projectTitle}</p>
        </div>
      ),
    },
    {
      key: "queue",
      header: "Queue",
      sort: (r) => r.queue,
      cell: (r) => <Pill tone="warning" dot={false}>{QUEUE_META[r.queue].label}</Pill>,
    },
    {
      key: "overBy",
      header: "Late by",
      align: "right",
      sort: (r) => r.overByMinutes,
      cell: (r) => (
        <span className="inline-flex items-center gap-1 rounded-full bg-danger-bg px-2.5 py-0.5 text-xs font-semibold tabular text-danger-ink">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {formatSpan(r.overByMinutes * MINUTE)}
        </span>
      ),
    },
    {
      key: "escalatedTo",
      header: "Escalated to",
      sort: (r) => r.escalatedTo,
      cell: (r) => <span className="text-xs font-medium text-pos-ink/80">{r.escalatedTo}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker={formatIstDayHeading()}
        title="Control tower"
        sub="Projects by status, every queue, late items, alerts and money taken today. Refreshes every minute."
      />

      {/* SynTax Today Row: Mint Pixel Hero Card + 4 KPI StatTiles */}
      <section className="grid grid-cols-1 gap-3.5 xl:grid-cols-12" aria-label="Operational summary">
        <div className="pixel-host relative flex min-h-[180px] flex-col overflow-hidden rounded-[14px] bg-mint p-5 text-[#141416] xl:col-span-4">
          <PixelField seed={12} count={34} cell={14} cols={20} rows={10} color="#c9f9d8" maxOpacity={0.75} />
          <p className="relative text-[12.5px] font-medium text-[#141416]/75">Immediate intervention</p>
          {topStalled ? (
            <>
              <p className="relative mt-2 truncate text-[18px] font-semibold tracking-[-0.02em]">
                {topStalled.code}: {topStalled.title}
              </p>
              <p className="relative text-[13px] text-[#141416]/75">Stalled project in no queue</p>
              <div className="relative mt-auto flex flex-wrap items-end justify-between gap-3 pt-4">
                <p className="text-[32px] font-semibold leading-none tracking-[-0.04em] tabular">
                  {data?.stalledProjects.length ?? 0}
                  <span className="ml-2 text-[14px] font-medium tracking-normal">stalled alert(s)</span>
                </p>
                <button
                  type="button"
                  onClick={() => navigate(`/ledger/${topStalled.id}`)}
                  className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#141416] px-4 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90"
                >
                  Open <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : topBreach ? (
            <>
              <p className="relative mt-2 truncate text-[18px] font-semibold tracking-[-0.02em]">{topBreach.projectCode}</p>
              <p className="relative text-[13px] text-[#141416]/75">{QUEUE_META[topBreach.queue].label}</p>
              <div className="relative mt-auto flex flex-wrap items-end justify-between gap-3 pt-4">
                <p className="text-[32px] font-semibold leading-none tracking-[-0.04em] tabular">
                  {formatSpan(topBreach.overByMinutes * MINUTE)}
                  <span className="ml-1.5 text-[14px] font-medium tracking-normal">late</span>
                </p>
                <button
                  type="button"
                  onClick={() => navigate(`/ledger/${topBreach.projectId}`)}
                  className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#141416] px-4 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90"
                >
                  Open <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <p className="relative mt-auto text-[18px] font-semibold">Every queue is on time.</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 xl:col-span-8">
          <StatTile
            label="Revenue today"
            tone="ink"
            loading={overviewQuery.isLoading}
            value={data ? formatInrShort(data.revenue.todayInrMinor) : "0"}
            foot={`${data?.revenue.capturedCountToday ?? 0} payment(s) captured`}
            to="/pnl"
          />
          <StatTile
            label="Revenue this month"
            tone="plain"
            loading={overviewQuery.isLoading}
            value={data ? formatInrShort(data.revenue.monthInrMinor) : "0"}
            foot={`${data?.revenue.capturedCountMonth ?? 0} captured this month`}
            to="/pnl"
          />
          <StatTile
            label="Active projects"
            tone="sky"
            loading={overviewQuery.isLoading}
            value={data ? String(data.activeProjects) : "0"}
            foot={`${data?.totalProjects ?? 0} total in ledger`}
            to="/ledger"
          />
          <StatTile
            label="Late in queue"
            tone="plain"
            loading={overviewQuery.isLoading}
            value={String(totalBreached)}
            foot={`${data?.stalledProjects.length ?? 0} stalled (no queue)`}
            to="/ledger"
          />
        </div>
      </section>

      {/* Collapsible Risk Radar / Live Operational Alerts (SynTax pattern) */}
      <section className="pos-card p-4" aria-labelledby="risk-radar-title">
        <button
          type="button"
          onClick={() => setRadarOpen((o) => !o)}
          aria-expanded={radarOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] text-left transition-colors hover:bg-pos-muted/40"
        >
          <h2 id="risk-radar-title" className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-pos-ink">
            <ShieldAlert className="h-4 w-4 shrink-0 text-sky" aria-hidden="true" />
            <span>Live alerts and stalled monitor</span>
            <span className="text-[12.5px] font-normal text-pos-ink/55">
              identity leaks, payment webhooks, queue age, stale projects, projects in no queue
            </span>
          </h2>
          <ChevronDown className={`h-4 w-4 shrink-0 text-pos-ink/60 transition-transform ${radarOpen ? "" : "-rotate-90"}`} />
        </button>

        <AnimatePresence initial={false}>
          {radarOpen && data ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
              className="overflow-hidden"
            >
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {data.alerts.map((al) => {
                  const active = selectedAlert?.id === al.id;
                  return (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => setSelectedAlert(active ? null : al)}
                      className={`flex cursor-pointer flex-col rounded-[12px] bg-pos-surface p-3.5 text-left ring-1 transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-pos-muted/60 ${
                        active
                          ? "ring-2 ring-sky"
                          : al.severity === "critical"
                            ? "ring-danger-dot/40"
                            : al.severity === "high"
                              ? "ring-warning-dot/40"
                              : "ring-pos-line"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {al.severity === "critical" ? (
                          <FileWarning className="h-4 w-4 text-danger-ink" />
                        ) : (
                          <AlarmClock className="h-4 w-4 text-warning-ink" />
                        )}
                        <Pill tone={al.severity === "critical" ? "danger" : al.severity === "high" ? "warning" : "info"} dot={false}>
                          {al.severity === "critical" ? "Critical" : al.severity === "high" ? "High" : "Medium"}
                        </Pill>
                      </div>
                      <p className="mt-2.5 text-[13px] font-semibold text-pos-ink">{al.title}</p>
                      <p className="mt-1 text-[12px] text-pos-ink/60">{al.detail}</p>
                      <p className="mt-auto pt-2 text-[11px] text-pos-ink/45">Since {formatRelative(al.since)}</p>
                    </button>
                  );
                })}
              </div>

              {selectedAlert ? (
                <div className="mt-3 flex items-center justify-between rounded-[12px] bg-pos-muted px-4 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-pos-ink">{selectedAlert.title}</p>
                    <p className="text-xs text-pos-ink/65">{selectedAlert.detail}</p>
                  </div>
                  {selectedAlert.projectId ? (
                    <Link
                      to={`/ledger/${selectedAlert.projectId}`}
                      className="inline-flex items-center gap-1 rounded-full bg-pos-ink px-3.5 py-1.5 text-xs font-medium text-pos-surface"
                    >
                      Inspect {selectedAlert.projectCode} <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>

      {/* Stalled projects explicit alert list */}
      {data && data.stalledProjects.length > 0 ? (
        <Note tone="warning">
          <strong>{data.stalledProjects.length} stalled project(s)</strong> currently sit in no operational queue:{" "}
          {data.stalledProjects.map((sp, i) => (
            <span key={sp.id}>
              {i > 0 ? ", " : ""}
              <Link to={`/ledger/${sp.id}`} className="font-semibold underline">
                {sp.code} ({sp.title})
              </Link>
            </span>
          ))}
        </Note>
      ) : null}

      {/* Projects by 7 Statuses + Queue Health */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <Panel title="Projects by status" sub="Click any status to inspect in the project ledger">
          {data ? (
            <div className="space-y-5">
              <SynTaxDonut
                data={statusDonut}
                centerLabel="All projects"
                centerValue={String(data.totalProjects)}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PROJECT_STATUS_ORDER.map((st) => (
                  <Link
                    key={st}
                    to={`/ledger?status=${st}`}
                    className="flex cursor-pointer items-center justify-between rounded-[10px] border border-pos-line/70 px-3 py-2 transition-colors hover:border-pos-accent/40 hover:bg-pos-tint/60"
                  >
                    <StatusPill status={st} />
                    <span className="tabular text-sm font-semibold text-pos-ink">{data.projectsByStatus[st]}</span>
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <div className="skeleton h-64 w-full rounded-xl" />
          )}
        </Panel>

        <Panel title="Queue health" sub="How many are waiting, how many are late, the oldest wait and the target for each queue" flush>
          <QueueTable
            rows={data?.queues}
            columns={queueColumns}
            rowKey={(r) => r.queue}
            loading={overviewQuery.isLoading}
            caption="Operational queue health"
            empty={{ icon: <AlertTriangle />, title: "No queues available" }}
          />
        </Panel>
      </div>

      {/* SLA Breaches List */}
      <Panel title="Late in queue" sub="Open a project to see its full history" flush>
        <QueueTable
          rows={data?.slaBreaches}
          columns={breachColumns}
          rowKey={(r) => r.id}
          href={(r) => `/ledger/${r.projectId}`}
          loading={overviewQuery.isLoading}
          caption="Projects late in a queue"
          empty={{
            icon: <Clock />,
            title: "Nothing is late",
            body: "Every project in a queue is within its time target.",
          }}
        />
      </Panel>
    </div>
  );
}
