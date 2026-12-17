import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, ShieldOff, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { fetchStaff, mutateRole } from "@/api/admin";
import { Note, PageHeader, Panel, Segmented } from "@/components/admin/kit";
import { Pill, RolePill } from "@/components/admin/pills";
import { QueueTable, type Column } from "@/components/admin/QueueTable";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { formatIstDate } from "@/lib/datetime";
import { STAFF_ROLES } from "@/lib/config";
import { toUserError } from "@/lib/user-error";
import { useOperator, useSession } from "@/providers/session";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import type { DirectoryUser, StaffRole } from "@/types/domain";

/** What AX-004 returns on success. The demo store returns the full user. */
type RoleMutationResult = Partial<DirectoryUser> & { userId?: string; role?: string; status?: string };

export default function RolesPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();

  const isFounder = operator.role === "FOUNDER";

  const [roleFilter, setRoleFilter] = useState<StaffRole | "ALL">("ALL");
  const [appointOpen, setAppointOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<DirectoryUser | null>(null);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [role, setRole] = useState<StaffRole>(isFounder ? "QQD" : "SUPERVISOR");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);

  const staffQuery = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: fetchStaff,
  });

  const roleMutation = useMutation({
    mutationFn: (payload: Parameters<typeof mutateRole>[0]) => mutateRole(payload, operator.id),
    onSuccess: (updatedRaw, vars) => {
      const updated = updatedRaw as RoleMutationResult | undefined;
      void queryClient.invalidateQueries({ queryKey: ["admin", "roles"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "people"] });
      // AX-004 returns { userId, role, status }, so names come from what the operator typed.
      const name = updated?.fullName ?? (vars.action === "appoint" ? vars.fullName : revokeTarget?.fullName) ?? vars.email;
      const roleLabel = updated?.role ?? vars.role;
      toast.success(vars.action === "appoint" ? `Appointed ${name} as ${roleLabel}.` : `Revoked ${name} (${roleLabel}).`);
      setAppointOpen(false);
      setRevokeTarget(null);
      setEmail("");
      setFullName("");
      setPhoneE164("");
      setReason("");
      setFormError(null);
    },
    onError: (err) => {
      setFormError(toUserError(err, "Could not update role."));
    },
  });

  // The form dialog stays open under the code prompt, so a 403, 409 or 422 from the
  // server still has somewhere to show.
  const runWithReauth = (fn: () => void) => {
    if (needsStepUpReauth()) {
      setPendingAction(() => fn);
      setReauthOpen(true);
      return;
    }
    fn();
  };

  const canManageTargetRole = (targetRole: StaffRole) => {
    if (targetRole === "QQD" || targetRole === "ADMIN" || targetRole === "FOUNDER") {
      return isFounder;
    }
    return isFounder || operator.role === "ADMIN";
  };

  const appointRoleOptions: { value: StaffRole; label: string }[] = isFounder
    ? [
        { value: "QQD", label: "QQD (Quoting, Quality & Disbursement)" },
        { value: "ADMIN", label: "Admin" },
        { value: "SUPERVISOR", label: "Supervisor" },
        { value: "SUPPORT", label: "Support" },
      ]
    : [
        { value: "SUPERVISOR", label: "Supervisor" },
        { value: "SUPPORT", label: "Support" },
      ];

  const rows = useMemo(() => {
    const all = staffQuery.data ?? [];
    return roleFilter === "ALL" ? all : all.filter((u) => u.role === roleFilter);
  }, [staffQuery.data, roleFilter]);

  const countsByRole = useMemo(() => {
    const map: Record<StaffRole, number> = { FOUNDER: 0, ADMIN: 0, QQD: 0, SUPERVISOR: 0, SUPPORT: 0 };
    for (const u of staffQuery.data ?? []) {
      if (u.role in map) map[u.role as StaffRole] += 1;
    }
    return map;
  }, [staffQuery.data]);

  const submitAppoint = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const payload = {
      action: "appoint" as const,
      email,
      fullName,
      phoneE164,
      role,
      reason,
    };
    runWithReauth(() => roleMutation.mutate(payload));
  };

  const submitRevoke = (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    setFormError(null);
    const payload = {
      action: "revoke" as const,
      email: revokeTarget.email,
      role: revokeTarget.role as StaffRole,
      reason,
    };
    runWithReauth(() => roleMutation.mutate(payload));
  };

  const columns: Column<DirectoryUser>[] = [
    {
      key: "name",
      header: "Staff member",
      sort: (r) => r.fullName,
      cell: (r) => (
        <div>
          <p className="font-semibold text-pos-ink">{r.fullName}</p>
          <p className="text-xs text-pos-ink/60">{r.email}</p>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      cell: (r) => <span className="tabular text-pos-ink/75">{r.phoneE164}</span>,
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
        <Pill tone={r.status === "active" ? "success" : "danger"}>
          {r.status === "active" ? "Active" : "Suspended"}
        </Pill>
      ),
    },
    {
      key: "projects",
      header: "Active load",
      cell: (r) => (
        <span className="tabular text-pos-ink/75">
          {r.role === "SUPERVISOR" ? `${r.staffProfile?.activeProjectsCount ?? 0} projects` : "All queues"}
        </span>
      ),
    },
    {
      key: "joined",
      header: "Joined",
      sort: (r) => r.createdAt,
      cell: (r) => <span className="text-xs text-pos-ink/65">{formatIstDate(r.createdAt)}</span>,
    },
    {
      key: "actions",
      header: "Control",
      align: "right",
      cell: (r) => {
        const staffRole = r.role as StaffRole;
        const isSelf = r.id === operator.id;
        const allowed = canManageTargetRole(staffRole) && r.status === "active" && !isSelf;
        if (!allowed) {
          return (
            <span className="text-xs text-pos-ink/45">
              {isSelf ? "Current session" : r.status !== "active" ? "Revoked" : !isFounder ? "Founder only" : "Protected"}
            </span>
          );
        }
        return (
          <Button
            size="xs"
            variant="danger-soft"
            onClick={() => {
              setFormError(null);
              setReason("");
              setRevokeTarget(r);
            }}
          >
            <ShieldOff className="h-3.5 w-3.5" /> Revoke
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Staff access"
        title="Roles"
        sub="Appoint or remove internal staff. A client or doer account can never be made staff."
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setFormError(null);
              setReason("");
              setRole(isFounder ? "QQD" : "SUPERVISOR");
              setAppointOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" /> Appoint staff
          </Button>
        }
      />

      {!isFounder ? (
        <Note tone="warning">
          You're signed in as Admin. You can manage Supervisors and Support. Only the founder can appoint or remove QQD and Admin staff.
        </Note>
      ) : (
        <Note tone="sky">
          Only the founder can appoint or remove QQD and Admin staff. The PRD's permission table also lists Admin for QQD; this follows the founder-only rule.
        </Note>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          aria-label="Filter staff by role"
          value={roleFilter}
          onChange={setRoleFilter}
          options={[
            { value: "ALL", label: "All staff", count: staffQuery.data?.length ?? 0 },
            ...STAFF_ROLES.map((r) => ({ value: r, label: r, count: countsByRole[r] })),
          ]}
        />
      </div>

      <Panel flush>
        <QueueTable
          rows={rows}
          columns={columns}
          rowKey={(r) => r.id}
          loading={staffQuery.isLoading}
          error={staffQuery.error}
          onRetry={() => void staffQuery.refetch()}
          caption="Internal staff directory"
          empty={{
            icon: <ShieldCheck />,
            title: "No staff members in this role",
            body: "Appoint a staff member or switch the role filter.",
          }}
        />
      </Panel>

      {/* Appoint Dialog */}
      <Dialog open={appointOpen} onOpenChange={setAppointOpen}>
        <DialogContent
          title="Appoint staff member"
          description="Creates a staff account, or changes the role of an existing one. The email and phone can't belong to a client or doer."
          footer={
            <>
              <Button variant="outline" onClick={() => setAppointOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="appoint-role-form" variant="primary" loading={roleMutation.isPending}>
                Confirm appointment
              </Button>
            </>
          }
        >
          <form id="appoint-role-form" onSubmit={submitAppoint} className="space-y-4">
            <Field label="Role" required>
              {() => (
                <Select
                  aria-label="Staff role"
                  value={role}
                  onChange={(v) => setRole(v)}
                  options={appointRoleOptions}
                />
              )}
            </Field>

            <Field label="Full name" required>
              {({ id }) => (
                <Input
                  id={id}
                  required
                  placeholder="Priya Deshmukh"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              )}
            </Field>

            <Field label="Work email" required>
              {({ id }) => (
                <Input
                  id={id}
                  type="email"
                  required
                  placeholder="priya.d@assignx.internal"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </Field>

            <Field label="Phone (E.164)" hint="Must be unique across clients, doers, and staff." required>
              {({ id }) => (
                <Input
                  id={id}
                  required
                  placeholder="+919810000088"
                  value={phoneE164}
                  onChange={(e) => setPhoneE164(e.target.value)}
                />
              )}
            </Field>

            <Field label="Reason" required>
              {({ id }) => (
                <Textarea
                  id={id}
                  required
                  placeholder="State why this staff appointment is being made."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              )}
            </Field>

            {formError ? (
              <div role="alert" className="rounded-[10px] bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger-ink">
                {formError}
              </div>
            ) : null}
          </form>
        </DialogContent>
      </Dialog>

      {/* Revoke Dialog */}
      <Dialog open={Boolean(revokeTarget)} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <DialogContent
          title={revokeTarget ? `Revoke ${revokeTarget.fullName}` : "Revoke access"}
          description="Their account is suspended and they are signed out everywhere straight away. The account and its history are kept."
          footer={
            <>
              <Button variant="outline" onClick={() => setRevokeTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" form="revoke-role-form" variant="danger" loading={roleMutation.isPending}>
                Revoke access
              </Button>
            </>
          }
        >
          <form id="revoke-role-form" onSubmit={submitRevoke} className="space-y-4">
            {revokeTarget ? (
              <div className="rounded-[12px] bg-pos-muted p-3 text-xs text-pos-ink/75">
                Revoking <strong className="text-pos-ink">{revokeTarget.role}</strong> access for{" "}
                <strong className="text-pos-ink">{revokeTarget.email}</strong>.
              </div>
            ) : null}

            <Field label="Reason for revocation" required>
              {({ id }) => (
                <Textarea
                  id={id}
                  required
                  placeholder="Required reason logged to the immutable audit trail."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              )}
            </Field>

            {formError ? (
              <div role="alert" className="rounded-[10px] bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger-ink">
                {formError}
              </div>
            ) : null}
          </form>
        </DialogContent>
      </Dialog>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel="change a staff role"
        onVerified={() => {
          const fn = pendingAction;
          setPendingAction(null);
          fn?.();
        }}
      />
    </div>
  );
}
