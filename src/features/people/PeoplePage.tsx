import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Users } from "lucide-react";
import { searchPeople } from "@/api/admin";
import { Money, Note, PageHeader, Panel } from "@/components/admin/kit";
import { Code, Pill, RolePill } from "@/components/admin/pills";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { formatIstDate, formatRelative } from "@/lib/datetime";
import type { DirectoryUser, UserRole } from "@/types/domain";

const ROLE_OPTIONS: { value: UserRole | "ALL"; label: string }[] = [
  { value: "ALL", label: "All roles" },
  { value: "CLIENT", label: "Client" },
  { value: "DOER", label: "Doer" },
  { value: "SUPERVISOR", label: "Supervisor" },
  { value: "QQD", label: "QQD" },
  { value: "SUPPORT", label: "Support" },
  { value: "ADMIN", label: "Admin" },
  { value: "FOUNDER", label: "Founder" },
];

const STATUS_OPTIONS: { value: "ALL" | "active" | "suspended" | "removed"; label: string }[] = [
  { value: "ALL", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
  { value: "removed", label: "Removed" },
];

export default function PeoplePage() {
  const [q, setQ] = useState("");
  const [role, setRole] = useState<UserRole | "ALL">("ALL");
  const [status, setStatus] = useState<"ALL" | "active" | "suspended" | "removed">("ALL");
  const [page, setPage] = useState(1);

  const peopleQuery = useQuery({
    queryKey: ["admin", "people", { q, role, status, page }],
    queryFn: () => searchPeople({ q: q.trim() || undefined, role, status, page }),
  });

  const totalPages = peopleQuery.data ? Math.max(1, Math.ceil(peopleQuery.data.total / peopleQuery.data.pageSize)) : 1;

  const columns: Column<DirectoryUser>[] = [
    {
      key: "name",
      header: "Name & contact",
      sort: (r) => r.fullName,
      cell: (r) => (
        <div>
          <p className="font-semibold text-pos-ink">{r.fullName}</p>
          <p className="text-xs text-pos-ink/60">
            {r.email} | {r.phoneE164}
          </p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sort: (r) => r.role,
      cell: (r) => (
        <div className="flex items-center gap-1.5">
          <RolePill role={r.role} />
          {r.doerProfile ? <Code>{r.doerProfile.doerCode}</Code> : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sort: (r) => r.status,
      cell: (r) => (
        <Pill tone={r.status === "active" ? "success" : r.status === "suspended" ? "warning" : "danger"}>
          {r.status === "active" ? "Active" : r.status === "suspended" ? "Suspended" : "Removed"}
        </Pill>
      ),
    },
    {
      key: "projects",
      header: "Projects",
      align: "right",
      sort: (r) => r.projectsCount,
      cell: (r) => <span className="tabular font-semibold">{r.projectsCount}</span>,
    },
    {
      key: "money",
      header: "Money total",
      align: "right",
      sort: (r) => r.totalMoneyInr,
      cell: (r) => <Money amount={r.totalMoneyInr} />,
    },
    {
      key: "signals",
      header: "Flags / Tickets",
      align: "right",
      cell: (r) => (
        <span className="tabular text-xs text-pos-ink/70">
          {r.flagsCount} flags / {r.ticketsCount} tickets
        </span>
      ),
    },
    {
      key: "activity",
      header: "Joined / Active",
      sort: (r) => r.lastActiveAt,
      cell: (r) => (
        <div className="whitespace-nowrap text-xs text-pos-ink/65">
          <div>{formatIstDate(r.createdAt)}</div>
          <div className="text-[11px] text-pos-ink/45">Active {formatRelative(r.lastActiveAt)}</div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Clients, doers, and internal staff"
        title="People"
        sub="Directory of every account on AssignX, Dolancer, and internal consoles. PAN and payout details stay masked until explicitly revealed."
      />

      <Note tone="muted">
        Privacy guard: email and phone searches never appear in the browser URL or query strings. Opening unmasked PII logs an audit entry.
      </Note>

      <Panel
        title="Search directory"
        sub={peopleQuery.data ? `${peopleQuery.data.total} accounts` : "Loading directory"}
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_200px_200px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pos-ink/45" />
            <Input
              aria-label="Search people"
              placeholder="Search by name, email, phone, doer code (R-1001), or project code (AX-000101)"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            aria-label="Filter by role"
            value={role}
            onChange={(v) => {
              setRole(v);
              setPage(1);
            }}
            options={ROLE_OPTIONS}
          />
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
      </Panel>

      <Panel flush>
        <QueueTable
          rows={peopleQuery.data?.items}
          columns={columns}
          rowKey={(r) => r.id}
          href={(r) => `/people/${r.id}`}
          loading={peopleQuery.isLoading}
          error={peopleQuery.error}
          onRetry={() => void peopleQuery.refetch()}
          caption="Unified people directory"
          empty={{
            icon: <Users />,
            title: "No accounts match these filters",
            body: "Clear the search query or switch role filters.",
            action: (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setQ("");
                  setRole("ALL");
                  setStatus("ALL");
                  setPage(1);
                }}
              >
                Reset filters
              </Button>
            ),
          }}
        />

        {peopleQuery.data && totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pos-line px-5 py-3 text-xs text-pos-ink/60">
            <span>
              Page {page} of {totalPages} ({peopleQuery.data.total} total)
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
