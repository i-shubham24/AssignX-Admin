import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Eye, Lock, ScrollText, Search } from "lucide-react";
import { fetchAuditLogs, fetchStaff } from "@/api/admin";
import { Note, PageHeader, Panel } from "@/components/admin/kit";
import { Code, Pill, RolePill } from "@/components/admin/pills";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { formatIstDateTime } from "@/lib/datetime";
import type { AuditAction, AuditLogEntry, AuditTargetType, UserRole } from "@/types/domain";

const ACTION_OPTIONS: { value: AuditAction | "ALL"; label: string }[] = [
  { value: "ALL", label: "All actions" },
  { value: "QUOTE_SET", label: "Quote set" },
  { value: "PAYMENT_CAPTURED", label: "Payment captured" },
  { value: "REFUND_EXECUTED", label: "Refund executed" },
  { value: "PAYOUT_EXECUTED", label: "Payout executed" },
  { value: "RESERVE_HELD", label: "Reserve held" },
  { value: "RESERVE_RELEASED", label: "Reserve released" },
  { value: "ROLE_APPOINTED", label: "Role appointed" },
  { value: "ROLE_REVOKED", label: "Role revoked" },
  { value: "USER_SUSPENDED", label: "User suspended" },
  { value: "USER_REMOVED", label: "User removed" },
  { value: "USER_REINSTATED", label: "User reinstated" },
  { value: "BLACKLIST_ADDED", label: "Blacklist added" },
  { value: "BLACKLIST_REMOVED", label: "Blacklist removed" },
  { value: "MESSAGE_MODERATED", label: "Message moderated" },
  { value: "CONFIG_CHANGED", label: "Config changed" },
  { value: "PNL_MANUAL_COST_UPDATED", label: "Manual opex updated" },
  { value: "PII_VIEWED", label: "PII viewed" },
  { value: "EXPORT_PII", label: "PII export" },
];

const ROLE_OPTIONS: { value: UserRole | "ALL"; label: string }[] = [
  { value: "ALL", label: "All roles" },
  { value: "FOUNDER", label: "Founder" },
  { value: "ADMIN", label: "Admin" },
  { value: "QQD", label: "QQD" },
  { value: "SUPERVISOR", label: "Supervisor" },
  { value: "SUPPORT", label: "Support" },
];

const TARGET_TYPE_OPTIONS: { value: AuditTargetType | "ALL"; label: string }[] = [
  { value: "ALL", label: "All target types" },
  { value: "project", label: "Project" },
  { value: "user", label: "User" },
  { value: "config", label: "Config" },
  { value: "blacklist", label: "Blacklist" },
  { value: "pnl", label: "P&L" },
  { value: "export", label: "Export" },
  { value: "message", label: "Message" },
];

function summarizeDiff(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string {
  const bStr = before ? JSON.stringify(before) : "none";
  const aStr = after ? JSON.stringify(after) : "none";
  const trim = (s: string) => (s.length > 42 ? `${s.slice(0, 42)}...` : s);
  return `${trim(bStr)} -> ${trim(aStr)}`;
}

export default function AuditLogPage() {
  const [actorId, setActorId] = useState<string>("ALL");
  const [role, setRole] = useState<UserRole | "ALL">("ALL");
  const [action, setAction] = useState<AuditAction | "ALL">("ALL");
  const [targetType, setTargetType] = useState<AuditTargetType | "ALL">("ALL");
  const [targetId, setTargetId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];

  const staffQuery = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: fetchStaff,
  });

  const auditQuery = useQuery({
    queryKey: ["admin", "audit", { actorId, role, action, targetType, targetId, from, to, currentCursor }],
    queryFn: () =>
      fetchAuditLogs({
        actorId,
        role,
        action,
        targetType,
        targetId: targetId.trim() || undefined,
        from: from || undefined,
        to: to || undefined,
        cursor: currentCursor,
        limit: 25,
      }),
  });

  const actorOptions = useMemo(() => {
    const base = [{ value: "ALL", label: "All actors" }];
    for (const s of staffQuery.data ?? []) {
      base.push({ value: s.id, label: s.fullName });
    }
    return base;
  }, [staffQuery.data]);

  const resetPaging = () => setCursorStack([]);

  const columns: Column<AuditLogEntry>[] = [
    {
      key: "at",
      header: "Time (IST)",
      sort: (r) => r.at,
      cell: (r) => <span className="whitespace-nowrap text-[12.5px] tabular text-pos-ink/75">{formatIstDateTime(r.at)}</span>,
    },
    {
      key: "actor",
      header: "Actor",
      sort: (r) => r.actor.name,
      cell: (r) => (
        <div className="flex items-center gap-2">
          <span className="font-medium text-pos-ink">{r.actor.name}</span>
          <RolePill role={r.actor.role} />
        </div>
      ),
    },
    {
      key: "action",
      header: "Action",
      sort: (r) => r.action,
      cell: (r) => (
        <Pill tone={r.action.includes("REMOVED") || r.action.includes("REVOKED") ? "danger" : r.action.includes("PII") ? "warning" : "info"} dot={false}>
          {r.action}
        </Pill>
      ),
    },
    {
      key: "target",
      header: "Target",
      cell: (r) => (
        <div className="min-w-0">
          <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-wide text-pos-ink/50">{r.target.type}</span>
          {r.target.type === "project" ? (
            <Link
              to={`/ledger/${encodeURIComponent(r.target.id)}`}
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-pos-accent hover:underline"
            >
              {r.target.label ?? r.target.id}
            </Link>
          ) : r.target.type === "user" ? (
            <Link
              to={`/people/${encodeURIComponent(r.target.id)}`}
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-pos-accent hover:underline"
            >
              {r.target.label ?? r.target.id}
            </Link>
          ) : (
            <span className="font-medium text-pos-ink">{r.target.label ?? r.target.id}</span>
          )}
        </div>
      ),
    },
    {
      key: "diff",
      header: "Before -> After",
      cell: (r) => <Code className="block max-w-[300px] truncate">{summarizeDiff(r.before, r.after)}</Code>,
    },
    {
      key: "ip",
      header: "IP",
      cell: (r) => <Code>{r.ip}</Code>,
    },
    {
      key: "inspect",
      header: "",
      align: "right",
      cell: (r) => (
        <Button
          size="xs"
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            setSelected(r);
          }}
        >
          <Eye className="h-3.5 w-3.5" /> Inspect
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Immutable governance record"
        title="Audit log"
        sub="Read-only record of every privileged action, money movement, role change, ban, moderation decision, and config edit."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pos-ink px-3.5 py-1.5 text-xs font-medium text-pos-surface">
            <Lock className="h-3.5 w-3.5 text-mint" aria-hidden="true" /> Append-only
          </span>
        }
      />

      <Note tone="sky">
        Audit entries are append-only at the database and API layers. No role, including Founder, can edit or delete any row.
      </Note>

      <Panel
        title="Filter events"
        sub={auditQuery.data ? `${auditQuery.data.total} matching entries` : "Loading audit history"}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <Select
              aria-label="Filter by actor"
              value={actorId}
              onChange={(v) => {
                setActorId(v);
                resetPaging();
              }}
              options={actorOptions}
            />
          </div>
          <div className="min-w-0">
            <Select
              aria-label="Filter by role"
              value={role}
              onChange={(v) => {
                setRole(v);
                resetPaging();
              }}
              options={ROLE_OPTIONS}
            />
          </div>
          <div className="min-w-0">
            <Select
              aria-label="Filter by action"
              value={action}
              onChange={(v) => {
                setAction(v);
                resetPaging();
              }}
              options={ACTION_OPTIONS}
            />
          </div>
          <div className="min-w-0">
            <Select
              aria-label="Filter by target type"
              value={targetType}
              onChange={(v) => {
                setTargetType(v);
                resetPaging();
              }}
              options={TARGET_TYPE_OPTIONS}
            />
          </div>
          <div className="relative min-w-0 sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-pos-ink/45" />
            <Input
              aria-label="Target ID or code"
              placeholder="Target ID or AX code"
              value={targetId}
              onChange={(e) => {
                setTargetId(e.target.value);
                resetPaging();
              }}
              className="pl-8"
            />
          </div>
          <div className="min-w-0">
            <Input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                resetPaging();
              }}
            />
          </div>
          <div className="min-w-0">
            <Input
              type="date"
              aria-label="To date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                resetPaging();
              }}
            />
          </div>
        </div>
      </Panel>

      <Panel flush>
        <QueueTable
          rows={auditQuery.data?.items}
          columns={columns}
          rowKey={(r) => r.id}
          onRowClick={(r) => setSelected(r)}
          loading={auditQuery.isLoading}
          error={auditQuery.error}
          onRetry={() => void auditQuery.refetch()}
          caption="Append-only AdminX audit log"
          empty={{
            icon: <ScrollText />,
            title: "No audit entries match these filters",
            body: "Clear one or more filters to inspect the full governance trail.",
            action: (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActorId("ALL");
                  setRole("ALL");
                  setAction("ALL");
                  setTargetType("ALL");
                  setTargetId("");
                  setFrom("");
                  setTo("");
                  resetPaging();
                }}
              >
                Reset filters
              </Button>
            ),
          }}
        />

        {auditQuery.data && (cursorStack.length > 0 || auditQuery.data.nextCursor) ? (
          <div className="flex items-center justify-between border-t border-pos-line px-5 py-3 text-xs text-pos-ink/60">
            <span>Showing {auditQuery.data.items.length} of {auditQuery.data.total} entries</span>
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="outline"
                disabled={cursorStack.length === 0}
                onClick={() => setCursorStack((s) => s.slice(0, -1))}
              >
                Newer
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={!auditQuery.data.nextCursor}
                onClick={() => {
                  const next = auditQuery.data?.nextCursor;
                  if (next) setCursorStack((s) => [...s, next]);
                }}
              >
                Older
              </Button>
            </div>
          </div>
        ) : null}
      </Panel>

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent
          wide
          title={selected ? `Audit entry ${selected.id}` : "Audit entry"}
          description={selected ? `${formatIstDateTime(selected.at)} by ${selected.actor.name} (${selected.actor.role})` : undefined}
        >
          {selected ? (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-1 gap-3 rounded-[12px] bg-pos-muted p-3.5 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase text-pos-ink/55">Action</p>
                  <p className="mt-0.5 font-semibold text-pos-ink">{selected.action}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase text-pos-ink/55">Target</p>
                  <p className="mt-0.5 font-semibold text-pos-ink">
                    {selected.target.type}: {selected.target.label ?? selected.target.id}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase text-pos-ink/55">Source IP</p>
                  <Code className="mt-0.5 block">{selected.ip}</Code>
                </div>
              </div>

              {selected.reason ? (
                <div>
                  <p className="text-xs font-semibold text-pos-ink/60">Recorded reason</p>
                  <p className="mt-1 rounded-[10px] border border-pos-line bg-pos-surface p-3 text-[13px]">{selected.reason}</p>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-semibold text-pos-ink/60">Before</p>
                  <pre className="max-h-60 overflow-auto rounded-[10px] bg-pos-muted p-3 font-mono text-xs text-pos-ink">
                    {selected.before ? JSON.stringify(selected.before, null, 2) : "null"}
                  </pre>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold text-pos-ink/60">After</p>
                  <pre className="max-h-60 overflow-auto rounded-[10px] bg-pos-muted p-3 font-mono text-xs text-pos-ink">
                    {selected.after ? JSON.stringify(selected.after, null, 2) : "null"}
                  </pre>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
