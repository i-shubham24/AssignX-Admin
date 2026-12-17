import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RotateCcw, Search, ShieldAlert, ShieldBan, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addBlacklistEntry,
  executeBanAction,
  fetchBlacklist,
  removeBlacklistEntry,
  searchPeople,
} from "@/api/admin";
import { Money, Note, PageHeader, Panel, Segmented } from "@/components/admin/kit";
import { Code, Pill, RolePill } from "@/components/admin/pills";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { formatIstDateTime } from "@/lib/datetime";
import { env } from "@/lib/env";
import { toUserError } from "@/lib/user-error";
import { useOperator, useSession } from "@/providers/session";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import type { BlacklistEntry, DirectoryUser } from "@/types/domain";

type TabMode = "users" | "blacklist";

/**
 * AX-005 accepts a raw phone but only a server-side hash for PAN and bank. Until the server takes a
 * raw PAN or account and hashes it itself (asked), live mode offers phone only.
 */
const BLACKLIST_TYPES: { value: "pan" | "phone" | "bank"; label: string }[] = env.demoMode
  ? [
      { value: "pan", label: "PAN number" },
      { value: "phone", label: "Phone number" },
      { value: "bank", label: "Bank account or UPI" },
    ]
  : [{ value: "phone", label: "Phone number" }];

/** AX-005 DELETE takes no reason yet, so the demo is the only place one can be kept. */
const REMOVAL_REASON_SAVED = env.demoMode;
type BanActionKind = "suspend" | "remove" | "reinstate";

function describeEffect(user: DirectoryUser, action: BanActionKind): string {
  if (user.role === "CLIENT") {
    if (action === "suspend") {
      return "Client cannot submit new tasks. Existing projects continue. Can still sign in.";
    }
    if (action === "remove") {
      return "Client access is revoked immediately. Active projects route to Support to refund or complete.";
    }
    return "Client account is restored to active status and can submit new tasks again.";
  }

  if (action === "suspend") {
    return "Doer receives no new offers. Active projects continue under supervisor direction. Cleared balance is still paid.";
  }
  if (action === "remove") {
    return "Access is revoked immediately. PAN, phone, and bank hashes move to the blacklist. Outstanding cleared balance is paid out. Active projects return to supervisors for reassignment.";
  }
  return "Doer account is restored to active status and may receive offers once verified.";
}

export default function BansPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabMode>("users");
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "CLIENT" | "DOER">("ALL");

  const [modalAction, setModalAction] = useState<{ user: DirectoryUser; action: BanActionKind } | null>(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastQueuedSettlement, setLastQueuedSettlement] = useState<{
    doerName: string;
    doerCode: string;
    amountInr: number;
    pendingInr: number;
    reassignedCount: number;
  } | null>(null);

  const [addBlOpen, setAddBlOpen] = useState(false);
  const [blHashType, setBlHashType] = useState<"pan" | "phone" | "bank">(BLACKLIST_TYPES[0]!.value);
  const [blIdentifier, setBlIdentifier] = useState("");
  const [blReason, setBlReason] = useState("");
  const [removeBlTarget, setRemoveBlTarget] = useState<BlacklistEntry | null>(null);
  const [removeBlReason, setRemoveBlReason] = useState("");

  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  const peopleQuery = useQuery({
    queryKey: ["admin", "bans-people", { q, roleFilter }],
    queryFn: () => searchPeople({ q: q.trim() || undefined, role: roleFilter === "ALL" ? "ALL" : roleFilter, page: 1 }),
  });

  const blacklistQuery = useQuery({
    queryKey: ["admin", "blacklist"],
    queryFn: fetchBlacklist,
  });

  const nonStaffUsers = useMemo(() => {
    return (peopleQuery.data?.items ?? []).filter((u) => u.role === "CLIENT" || u.role === "DOER");
  }, [peopleQuery.data]);

  const banMutation = useMutation({
    mutationFn: (payload: { userId: string; action: BanActionKind; reason: string }) =>
      executeBanAction(payload, operator.id),
    onSuccess: (res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "bans-people"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "people"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "blacklist"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "ledger"] });
      // The live response may be smaller than the demo's; fall back to what the operator picked.
      const target = res?.user ?? (peopleQuery.data?.items ?? []).find((u) => u.id === vars.userId);
      const name = target?.fullName ?? "the account";
      if (vars.action === "remove" && target?.role === "DOER") {
        setLastQueuedSettlement({
          doerName: name,
          doerCode: target.doerProfile?.doerCode ?? "",
          amountInr: typeof res?.payoutQueuedInr === "number" ? res.payoutQueuedInr : 0,
          pendingInr: typeof res?.pendingBalanceInr === "number" ? res.pendingBalanceInr : 0,
          reassignedCount: typeof res?.affectedProjects === "number" ? res.affectedProjects : 0,
        });
      }
      const verb = vars.action === "suspend" ? "Suspended" : vars.action === "remove" ? "Removed" : "Reinstated";
      toast.success(`${verb} ${name}.`);
      setModalAction(null);
      setReason("");
      setActionError(null);
    },
    onError: (err) => setActionError(toUserError(err, "Could not execute ban action.")),
  });

  const addBlMutation = useMutation({
    mutationFn: () =>
      addBlacklistEntry({ hashType: blHashType, rawIdentifier: blIdentifier, reason: blReason }, operator.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "blacklist"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      toast.success("Added entry to blacklist.");
      setAddBlOpen(false);
      setBlIdentifier("");
      setBlReason("");
      setActionError(null);
    },
    onError: (err) => setActionError(toUserError(err, "Could not add blacklist entry.")),
  });

  const removeBlMutation = useMutation({
    mutationFn: (id: string) => removeBlacklistEntry(id, removeBlReason, operator.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "blacklist"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      toast.success("Removed entry from blacklist.");
      setRemoveBlTarget(null);
      setRemoveBlReason("");
      setActionError(null);
    },
    onError: (err) => setActionError(toUserError(err, "Could not remove blacklist entry.")),
  });

  // The action dialog stays open under the code prompt, so a server error after the
  // check still shows inside it.
  const runWithReauth = (fn: () => void) => {
    if (needsStepUpReauth()) {
      setPendingAction(() => fn);
      setReauthOpen(true);
      return;
    }
    fn();
  };

  const userColumns: Column<DirectoryUser>[] = [
    {
      key: "name",
      header: "User",
      sort: (r) => r.fullName,
      cell: (r) => (
        <div>
          <Link to={`/people/${r.id}`} className="font-semibold text-pos-ink hover:text-pos-accent hover:underline">
            {r.fullName}
          </Link>
          <p className="text-xs text-pos-ink/60">
            {r.email} {r.doerProfile ? `(${r.doerProfile.doerCode})` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sort: (r) => r.role,
      cell: (r) => <RolePill role={r.role} />,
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
      key: "balance",
      header: "Cleared balance",
      align: "right",
      sort: (r) => r.doerProfile?.balanceAvailableInr ?? 0,
      cell: (r) =>
        r.doerProfile ? (
          <Money amount={r.doerProfile.balanceAvailableInr} />
        ) : (
          <span className="text-xs text-pos-ink/45">Not applicable</span>
        ),
    },
    {
      key: "actions",
      header: "Intervention",
      align: "right",
      cell: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {r.status === "active" ? (
            <>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setActionError(null);
                  setReason("");
                  setModalAction({ user: r, action: "suspend" });
                }}
              >
                Suspend
              </Button>
              <Button
                size="xs"
                variant="danger-soft"
                onClick={() => {
                  setActionError(null);
                  setReason("");
                  setModalAction({ user: r, action: "remove" });
                }}
              >
                Remove
              </Button>
            </>
          ) : r.status === "suspended" ? (
            <>
              <Button
                size="xs"
                variant="soft"
                onClick={() => {
                  setActionError(null);
                  setReason("");
                  setModalAction({ user: r, action: "reinstate" });
                }}
              >
                <RotateCcw className="h-3 w-3" /> Reinstate
              </Button>
              <Button
                size="xs"
                variant="danger-soft"
                onClick={() => {
                  setActionError(null);
                  setReason("");
                  setModalAction({ user: r, action: "remove" });
                }}
              >
                Remove
              </Button>
            </>
          ) : (
            <span className="text-xs text-pos-ink/50">Removed and blacklisted</span>
          )}
        </div>
      ),
    },
  ];

  const blacklistColumns: Column<BlacklistEntry>[] = [
    {
      key: "type",
      header: "Hash type",
      sort: (r) => r.hashType,
      cell: (r) => <Pill tone="info" dot={false}>{r.hashType.toUpperCase()}</Pill>,
    },
    {
      key: "masked",
      header: "Masked identifier",
      cell: (r) => <Code className="font-semibold text-pos-ink">{r.maskedIdentifier}</Code>,
    },
    {
      key: "hash",
      header: "Hash digest",
      cell: (r) => <Code className="text-[11px] text-pos-ink/60">{r.hashValue}</Code>,
    },
    {
      key: "reason",
      header: "Reason",
      cell: (r) => <span className="text-pos-ink/80">{r.reason}</span>,
    },
    {
      key: "addedBy",
      header: "Added by",
      cell: (r) => (
        <div className="text-xs">
          <p className="font-medium text-pos-ink">{r.addedByName}</p>
          <p className="text-pos-ink/55">{formatIstDateTime(r.createdAt)}</p>
        </div>
      ),
    },
    {
      key: "remove",
      header: "",
      align: "right",
      cell: (r) => (
        <Button
          size="xs"
          variant="danger-soft"
          onClick={() => {
            setActionError(null);
            setRemoveBlReason("");
            setRemoveBlTarget(r);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" /> Remove
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Moderation"
        title="Bans and blacklist"
        sub="Suspend or remove clients and doers. Staff are handled in Roles."
        actions={
          <Segmented
            aria-label="Bans view"
            value={tab}
            onChange={setTab}
            options={[
              { value: "users", label: "Clients & Doers", count: nonStaffUsers.length },
              { value: "blacklist", label: "Blacklist", count: blacklistQuery.data?.length ?? 0 },
            ]}
          />
        }
      />

      {lastQueuedSettlement ? (
        <Note tone="mint">
          <strong>{lastQueuedSettlement.doerName} removed.</strong>{" "}
          {lastQueuedSettlement.amountInr > 0 ? (
            <>
              <Money amount={lastQueuedSettlement.amountInr} /> they had already earned is with QQD to pay out.{" "}
            </>
          ) : (
            "They had no earned balance waiting. "
          )}
          {lastQueuedSettlement.pendingInr > 0 ? (
            <>
              <Money amount={lastQueuedSettlement.pendingInr} /> not yet cleared is still owed and is paid when it clears.{" "}
            </>
          ) : null}
          {lastQueuedSettlement.reassignedCount > 0
            ? `${lastQueuedSettlement.reassignedCount} of their projects went back to the supervisor to find a new doer.`
            : "None of their projects needed a new doer."}
        </Note>
      ) : null}

      {tab === "users" ? (
        <>
          <Panel title="Find client or doer" sub="Search by name, email, phone, or doer code">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pos-ink/45" />
                <Input
                  aria-label="Search clients or doers"
                  placeholder="Name, email, phone, or R-1001"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Segmented
                aria-label="Filter role"
                value={roleFilter}
                onChange={setRoleFilter}
                options={[
                  { value: "ALL", label: "All" },
                  { value: "CLIENT", label: "Clients" },
                  { value: "DOER", label: "Doers" },
                ]}
              />
            </div>
          </Panel>

          <Panel flush>
            <QueueTable
              rows={nonStaffUsers}
              columns={userColumns}
              rowKey={(r) => r.id}
              loading={peopleQuery.isLoading}
              error={peopleQuery.error}
              onRetry={() => void peopleQuery.refetch()}
              caption="Clients and doers moderation table"
              empty={{
                icon: <ShieldBan />,
                title: "No clients or doers match this search",
                body: "Try another search or open the blacklist.",
              }}
            />
          </Panel>
        </>
      ) : (
        <Panel
          title="Hash blacklist"
          sub="Only a masked value and a one-way hash are kept. Sign-ups and payout accounts that match are blocked."
          actions={
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setActionError(null);
                setBlIdentifier("");
                setBlReason("");
                setAddBlOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add manual entry
            </Button>
          }
          flush
        >
          <QueueTable
            rows={blacklistQuery.data}
            columns={blacklistColumns}
            rowKey={(r) => r.id}
            loading={blacklistQuery.isLoading}
            error={blacklistQuery.error}
            onRetry={() => void blacklistQuery.refetch()}
            caption="Blacklisted identity hashes"
            empty={{
              icon: <ShieldAlert />,
              title: "Blacklist is empty",
              body: "Entries are added when a doer is removed, or by hand here.",
            }}
          />
        </Panel>
      )}

      {/* Suspend / Remove / Reinstate Modal */}
      <Dialog open={Boolean(modalAction)} onOpenChange={(o) => !o && setModalAction(null)}>
        <DialogContent
          title={
            modalAction
              ? `${modalAction.action.charAt(0).toUpperCase() + modalAction.action.slice(1)} ${modalAction.user.fullName}`
              : "Confirm action"
          }
          description="Confirm the operational and financial effects below before proceeding."
          footer={
            <>
              <Button variant="outline" onClick={() => setModalAction(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="ban-action-form"
                variant={modalAction?.action === "reinstate" ? "primary" : "danger"}
                loading={banMutation.isPending}
              >
                Confirm {modalAction?.action}
              </Button>
            </>
          }
        >
          {modalAction ? (
            <form
              id="ban-action-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (reason.trim().length < 5) {
                  setActionError("Provide a reason of at least 5 characters.");
                  return;
                }
                setActionError(null);
                const payload = {
                  userId: modalAction.user.id,
                  action: modalAction.action,
                  reason,
                };
                runWithReauth(() => banMutation.mutate(payload));
              }}
              className="space-y-4"
            >
              <div className="rounded-[12px] border border-pos-line bg-pos-muted p-3.5 text-[13px] text-pos-ink">
                <p className="font-semibold">What happens next</p>
                <p className="mt-1 text-pos-ink/80">{describeEffect(modalAction.user, modalAction.action)}</p>
              </div>

              {modalAction.action === "remove" && modalAction.user.role === "DOER" && modalAction.user.doerProfile ? (
                <div className="rounded-[12px] border border-mint/60 bg-mint/15 p-3.5 text-[13px] text-pos-ink">
                  <p className="font-semibold">Outstanding cleared balance to be paid out</p>
                  <p className="mt-1 text-lg font-bold tabular">
                    <Money amount={modalAction.user.doerProfile.balanceAvailableInr} />
                  </p>
                  <p className="mt-1 text-xs text-pos-ink/70">
                    Money a doer has already earned is always paid, even on removal. This goes to QQD to pay out, less TDS where it applies.
                  </p>
                </div>
              ) : null}

              <Field label="Reason" required error={actionError}>
                {({ id, describedBy, invalid }) => (
                  <Textarea
                    id={id}
                    required
                    placeholder="Required reason recorded in the audit log."
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                  />
                )}
              </Field>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Add Blacklist Entry Modal */}
      <Dialog open={addBlOpen} onOpenChange={setAddBlOpen}>
        <DialogContent
          title="Add manual blacklist entry"
          description="Only a masked value and a one-way hash are kept. The full number is never stored."
          footer={
            <>
              <Button variant="outline" onClick={() => setAddBlOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="add-bl-form"
                variant="primary"
                loading={addBlMutation.isPending}
              >
                Add to blacklist
              </Button>
            </>
          }
        >
          <form
            id="add-bl-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (blIdentifier.trim().length < 4) {
                setActionError("Enter a valid identifier before hashing (minimum 4 characters).");
                return;
              }
              if (blReason.trim().length < 5) {
                setActionError("Provide a reason of at least 5 characters.");
                return;
              }
              setActionError(null);
              runWithReauth(() => addBlMutation.mutate());
            }}
            className="space-y-4"
          >
            <Field label="Identifier type" required>
              {() => (
                <Select
                  aria-label="Identifier type"
                  value={blHashType}
                  onChange={setBlHashType}
                  options={BLACKLIST_TYPES}
                />
              )}
            </Field>
            <Field label="Number" required>
              {({ id }) => (
                <Input
                  id={id}
                  required
                  placeholder={blHashType === "pan" ? "ABCDE1234F" : blHashType === "phone" ? "+919800000000" : "329801000441"}
                  value={blIdentifier}
                  onChange={(e) => setBlIdentifier(e.target.value)}
                />
              )}
            </Field>
            <Field label="Reason" required error={actionError}>
              {({ id }) => (
                <Textarea
                  id={id}
                  required
                  placeholder="Why this identifier is blacklisted."
                  value={blReason}
                  onChange={(e) => setBlReason(e.target.value)}
                />
              )}
            </Field>
          </form>
        </DialogContent>
      </Dialog>

      {/* Remove Blacklist Entry Modal */}
      <Dialog open={Boolean(removeBlTarget)} onOpenChange={(o) => !o && setRemoveBlTarget(null)}>
        <DialogContent
          title="Remove blacklist entry"
          description={removeBlTarget ? `Remove ${removeBlTarget.hashType.toUpperCase()} (${removeBlTarget.maskedIdentifier}) from blacklist?` : undefined}
          footer={
            <>
              <Button variant="outline" onClick={() => setRemoveBlTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="remove-bl-form"
                variant="danger"
                loading={removeBlMutation.isPending}
              >
                Confirm removal
              </Button>
            </>
          }
        >
          {removeBlTarget ? (
            <form
              id="remove-bl-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (REMOVAL_REASON_SAVED && removeBlReason.trim().length < 5) {
                  setActionError("Provide a reason of at least 5 characters.");
                  return;
                }
                setActionError(null);
                const targetId = removeBlTarget.id;
                runWithReauth(() => removeBlMutation.mutate(targetId));
              }}
              className="space-y-4"
            >
              {!REMOVAL_REASON_SAVED ? (
                <p className="text-xs text-pos-ink/60">The audit log records who removed it and when.</p>
              ) : null}
              {actionError && !REMOVAL_REASON_SAVED ? (
                <p role="alert" className="text-xs font-medium text-danger-ink">
                  {actionError}
                </p>
              ) : null}
              {REMOVAL_REASON_SAVED ? (
              <Field label="Reason" required error={actionError}>
                {({ id }) => (
                  <Textarea
                    id={id}
                    required
                    placeholder="Shown in the audit log."
                    value={removeBlReason}
                    onChange={(e) => setRemoveBlReason(e.target.value)}
                  />
                )}
              </Field>
              ) : null}
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel="change this account or the blacklist"
        onVerified={() => {
          const fn = pendingAction;
          setPendingAction(null);
          fn?.();
        }}
      />
    </div>
  );
}
