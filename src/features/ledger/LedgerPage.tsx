import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Lock, Search } from "lucide-react";
import { fetchConfigs, fetchLedgerProjects } from "@/api/admin";
import { Money, Note, PageHeader, Panel } from "@/components/admin/kit";
import { CategoryBadge, Code, StatusPill, UrgencyPill } from "@/components/admin/pills";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { DEFAULT_CATEGORIES, PROJECT_STATUS_META, PROJECT_STATUS_ORDER } from "@/lib/config";
import { formatIstDate, formatRelative } from "@/lib/datetime";
import type { CategoryConfig, ProjectLedgerRow, ProjectStatus } from "@/types/domain";

const STATUS_OPTIONS: { value: ProjectStatus | "ALL"; label: string }[] = [
  { value: "ALL", label: "All statuses" },
  ...PROJECT_STATUS_ORDER.map((s) => ({ value: s, label: PROJECT_STATUS_META[s].label })),
];

export default function LedgerPage() {
  const [searchParams] = useSearchParams();
  const initialStatus = (searchParams.get("status") as ProjectStatus | null) ?? "ALL";

  const [q, setQ] = useState("");
  const [status, setStatus] = useState<ProjectStatus | "ALL">(
    PROJECT_STATUS_ORDER.includes(initialStatus as ProjectStatus) ? initialStatus : "ALL",
  );
  const [category, setCategory] = useState<string>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const configsQuery = useQuery({
    queryKey: ["admin", "config"],
    queryFn: fetchConfigs,
    staleTime: 60_000,
  });

  const categoryOptions = useMemo(() => {
    const liveCats = (configsQuery.data?.find((c) => c.key === "categories")?.value as CategoryConfig[] | undefined) ?? DEFAULT_CATEGORIES;
    return [{ value: "ALL", label: "All categories" }, ...liveCats.map((c) => ({ value: c.slug, label: c.label }))];
  }, [configsQuery.data]);

  const invalidDateRange = Boolean(from && to && from > to);

  useEffect(() => {
    const nextStatus = searchParams.get("status");
    if (nextStatus && PROJECT_STATUS_ORDER.includes(nextStatus as ProjectStatus)) {
      setStatus(nextStatus as ProjectStatus);
      setPage(1);
    }
  }, [searchParams]);

  const ledgerQuery = useQuery({
    queryKey: ["admin", "ledger", { q, status, category, from, to, page }],
    queryFn: () =>
      fetchLedgerProjects({
        q: q.trim() || undefined,
        status,
        category,
        from: from || undefined,
        to: to || undefined,
        page,
        pageSize: 25,
      }),
  });

  const totalPages = ledgerQuery.data ? Math.max(1, Math.ceil(ledgerQuery.data.total / ledgerQuery.data.pageSize)) : 1;

  const columns: Column<ProjectLedgerRow>[] = [
    {
      key: "code",
      header: "Code",
      sort: (r) => r.code,
      cell: (r) => (
        <div className="space-y-0.5">
          <Code className="font-semibold text-pos-ink">{r.code}</Code>
          <div>
            <UrgencyPill urgency={r.urgency} hideStandard />
          </div>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      sort: (r) => r.category,
      cell: (r) => (
        <div className="max-w-[220px] space-y-1">
          <CategoryBadge category={r.category} />
          <p className="truncate text-xs text-pos-ink/70">{r.title}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sort: (r) => r.status,
      cell: (r) => <StatusPill status={r.status} />,
    },
    {
      key: "client",
      header: "Client",
      sort: (r) => r.clientName,
      cell: (r) => <span className="font-medium text-pos-ink">{r.clientName}</span>,
    },
    {
      key: "supervisor",
      header: "Supervisor",
      sort: (r) => r.supervisorName ?? "",
      cell: (r) => <span className="text-pos-ink/75">{r.supervisorName ?? "Unassigned"}</span>,
    },
    {
      key: "quote",
      header: "Quote",
      align: "right",
      sort: (r) => r.quoteAmountInr ?? 0,
      cell: (r) => <Money amount={r.quoteAmountInr} />,
    },
    {
      key: "paid",
      header: "Paid",
      align: "right",
      sort: (r) => r.paidInr,
      cell: (r) => <Money amount={r.paidInr} />,
    },
    {
      key: "refunded",
      header: "Refunded",
      align: "right",
      sort: (r) => r.refundedInr,
      cell: (r) => <Money amount={r.refundedInr} className={r.refundedInr > 0 ? "text-danger-ink" : "text-pos-ink/50"} />,
    },
    {
      key: "doerCost",
      header: "Doer cost",
      align: "right",
      sort: (r) => r.doerCostInr,
      cell: (r) => <Money amount={r.doerCostInr} />,
    },
    {
      key: "supShare",
      header: "Supervisor share",
      align: "right",
      sort: (r) => r.supervisorShareInr,
      cell: (r) => <Money amount={r.supervisorShareInr} />,
    },
    {
      key: "margin",
      header: "Margin",
      align: "right",
      sort: (r) => r.marginInr,
      cell: (r) => (
        <Money
          amount={r.marginInr}
          className={r.marginInr > 0 ? "text-pos-green" : r.marginInr < 0 ? "text-danger-ink" : "text-pos-ink/50"}
        />
      ),
    },
    {
      key: "created",
      header: "Created / Updated",
      sort: (r) => r.updatedAt,
      cell: (r) => (
        <div className="whitespace-nowrap text-xs text-pos-ink/65">
          <div>{formatIstDate(r.createdAt)}</div>
          <div className="text-[11px] text-pos-ink/45">Updated {formatRelative(r.updatedAt)}</div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Read-only lifecycle and money ledger"
        title="Projects"
        sub="Complete searchable record of every project, quote, payment, refund, doer cost, supervisor share, and realized margin."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pos-muted px-3.5 py-1.5 text-xs font-medium text-pos-ink/75">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Read-only ledger
          </span>
        }
      />

      <Note tone="muted">
        AdminX observes project records without modifying day-to-day workflow. Operational quoting, assignment, and delivery happen in Supervisor Portal.
      </Note>

      <Panel
        title="Filter projects"
        sub={ledgerQuery.data ? `${ledgerQuery.data.total} projects found` : "Loading project ledger"}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative min-w-0 sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pos-ink/45" />
            <Input
              aria-label="Search projects"
              placeholder="Search by code (AX-000101), title, client, or supervisor"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <div className="min-w-0">
            <Select
              aria-label="Filter by status"
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={STATUS_OPTIONS}
            />
          </div>
          <div className="min-w-0">
            <Select
              aria-label="Filter by category"
              value={category}
              onChange={(v) => {
                setCategory(v);
                setPage(1);
              }}
              options={categoryOptions}
            />
          </div>
          <div className="min-w-0">
            <Input
              type="date"
              aria-label="Created from"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="min-w-0">
            <Input
              type="date"
              aria-label="Created to"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="flex items-center sm:col-span-2">
            {invalidDateRange ? (
              <span role="alert" className="text-xs font-medium text-danger-ink">
                Created from date cannot be after Created to date.
              </span>
            ) : q || status !== "ALL" || category !== "ALL" || from || to ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setQ("");
                  setStatus("ALL");
                  setCategory("ALL");
                  setFrom("");
                  setTo("");
                  setPage(1);
                }}
              >
                Reset filters
              </Button>
            ) : (
              <span className="text-xs text-pos-ink/50">Dates filter by project creation date (IST).</span>
            )}
          </div>
        </div>
      </Panel>

      <Panel flush>
        <QueueTable
          rows={ledgerQuery.data?.items}
          columns={columns}
          rowKey={(r) => r.id}
          href={(r) => `/ledger/${r.id}`}
          loading={ledgerQuery.isLoading}
          error={ledgerQuery.error}
          onRetry={() => void ledgerQuery.refetch()}
          caption="Projects ledger"
          empty={{
            icon: <BookOpen />,
            title: "No projects match these filters",
            body: "Clear filters or adjust the date range to browse all projects.",
            action: (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setQ("");
                  setStatus("ALL");
                  setCategory("ALL");
                  setFrom("");
                  setTo("");
                  setPage(1);
                }}
              >
                Reset filters
              </Button>
            ),
          }}
        />

        {ledgerQuery.data && totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-pos-line px-5 py-3 text-xs text-pos-ink/60">
            <span>
              Page {page} of {totalPages} ({ledgerQuery.data.total} total)
            </span>
            <div className="flex items-center gap-2">
              <Button size="xs" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </Button>
              <Button size="xs" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
