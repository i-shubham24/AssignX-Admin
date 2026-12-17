import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Lock } from "lucide-react";
import { toast } from "sonner";
import { fetchPersonDetail, unmaskPersonPii } from "@/api/admin";
import { ErrorState, KeyValue, Money, Note, PageHeader, Panel, StatTile } from "@/components/admin/kit";
import { Code, Pill, RolePill, StatusPill } from "@/components/admin/pills";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { formatIstDate, formatIstDateTime } from "@/lib/datetime";
import { toUserError } from "@/lib/user-error";
import { useOperator, useSession } from "@/providers/session";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import type { PersonPiiReveal } from "@/types/domain";

export default function PersonDetailPage() {
  const { userId = "" } = useParams();
  const operator = useOperator();
  const { locked, needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();

  const [piiOpen, setPiiOpen] = useState(false);
  const [piiReason, setPiiReason] = useState("");
  const [piiError, setPiiError] = useState<string | null>(null);
  const [revealedPii, setRevealedPii] = useState<PersonPiiReveal | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);

  // Security hygiene: immediately mask opened PII when the session locks or target user changes.
  useEffect(() => {
    if (locked) setRevealedPii(null);
  }, [locked]);

  useEffect(() => {
    setRevealedPii(null);
  }, [userId]);

  const detailQuery = useQuery({
    queryKey: ["admin", "people", userId],
    queryFn: () => fetchPersonDetail(userId),
    enabled: Boolean(userId),
  });

  const unmaskMutation = useMutation({
    mutationFn: () => unmaskPersonPii(userId, piiReason, operator.id),
    onSuccess: (res) => {
      setRevealedPii(res);
      setPiiOpen(false);
      setPiiReason("");
      setPiiError(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "people", userId] });
      toast.success("Details shown. This view is recorded in the audit log.");
    },
    onError: (err) => setPiiError(toUserError(err, "Could not show these details.")),
  });

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="skeleton h-9 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="skeleton h-32 rounded-[14px]" />
          <div className="skeleton h-32 rounded-[14px]" />
          <div className="skeleton h-32 rounded-[14px]" />
          <div className="skeleton h-32 rounded-[14px]" />
        </div>
      </div>
    );
  }

  if (detailQuery.error || !detailQuery.data) {
    return <ErrorState error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />;
  }

  const d = detailQuery.data;
  const u = d.user;

  const submitUnmask = (e: React.FormEvent) => {
    e.preventDefault();
    setPiiError(null);
    if (needsStepUpReauth()) {
      // Keep the reason dialog open under the code prompt so a server error still shows.
      setReauthOpen(true);
      return;
    }
    unmaskMutation.mutate();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ to: "/people", label: "Back to people" }}
        kicker={
          <span className="inline-flex items-center gap-2">
            <RolePill role={u.role} />
            <Pill tone={u.status === "active" ? "success" : u.status === "suspended" ? "warning" : "danger"}>
              {u.status}
            </Pill>
            {u.doerProfile ? <Code>{u.doerProfile.doerCode}</Code> : null}
          </span>
        }
        title={u.fullName}
        sub={`${u.email} | ${u.phoneE164}`}
        actions={
          u.doerProfile ? (
            revealedPii ? (
              <Button variant="outline" onClick={() => setRevealedPii(null)}>
                <EyeOff className="h-4 w-4" /> Hide details
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setPiiError(null);
                  setPiiOpen(true);
                }}
              >
                <Eye className="h-4 w-4" /> Show PAN and bank details
              </Button>
            )
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Projects" tone="ink" value={String(u.projectsCount)} foot={`Joined ${formatIstDate(u.createdAt)}`} />
        <StatTile label="Money total" tone="sky" value={<Money amount={u.totalMoneyInr} />} foot="Cumulative INR" />
        <StatTile label="Flags" tone="plain" value={String(u.flagsCount)} foot="Project escalations" />
        <StatTile label="Tickets" tone="plain" value={String(u.ticketsCount)} foot="Support tickets" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Profile details">
          <KeyValue
            cols={2}
            items={[
              { k: "Account ID", v: <Code>{u.id}</Code> },
              { k: "Date of birth", v: u.dateOfBirth ?? "Not recorded" },
              { k: "Joined (IST)", v: formatIstDateTime(u.createdAt) },
              { k: "Last active (IST)", v: formatIstDateTime(u.lastActiveAt) },
              ...(u.clientProfile
                ? [
                    { k: "Client segment", v: u.clientProfile.segment },
                    { k: "Business name", v: u.clientProfile.businessName ?? "Individual" },
                    { k: "GSTIN", v: u.clientProfile.gstin ?? "None" },
                    { k: "Credits balance", v: <Money amount={u.clientProfile.creditBalanceInr} /> },
                    { k: "Acquisition source", v: u.clientProfile.acquisitionSource },
                  ]
                : []),
              ...(u.doerProfile
                ? [
                    { k: "Level", v: `Level ${u.doerProfile.level}` },
                    { k: "Verification", v: u.doerProfile.verificationStatus },
                    { k: "Cleared balance", v: <Money amount={u.doerProfile.balanceAvailableInr} /> },
                    { k: "Pending balance", v: <Money amount={u.doerProfile.balancePendingInr} /> },
                    { k: "FY paid total", v: <Money amount={u.doerProfile.fyPaidTotalInr} /> },
                    { k: "FY TDS deducted", v: <Money amount={u.doerProfile.fyTdsDeductedInr} /> },
                  ]
                : []),
            ]}
          />
        </Panel>

        <Panel title="Protected PII and payout record" sub="Hidden by default. Showing them is recorded in the audit log.">
          {!u.doerProfile ? (
            <p className="text-sm text-pos-ink/60">No encrypted PAN or bank payout details on this role.</p>
          ) : revealedPii ? (
            <div className="space-y-3 rounded-[12px] border border-warning-dot/40 bg-warning-bg/50 p-4 text-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-warning-ink">
                <Lock className="h-3.5 w-3.5" /> Unmasked for this session view (audit event recorded)
              </div>
              <KeyValue
                cols={2}
                items={[
                  { k: "PAN", v: <Code>{revealedPii.panNumber ?? "Not on file"}</Code> },
                  { k: "Account / UPI", v: <Code>{revealedPii.bankAccountOrUpi ?? "Not on file"}</Code> },
                  { k: "IFSC / Status", v: revealedPii.ifscOrHandle ?? "Verified" },
                  { k: "Retention", v: revealedPii.documentsNote ?? "Kept under the data retention policy" },
                ]}
              />
            </div>
          ) : (
            <div className="space-y-3">
              <Note tone="muted">
                PAN and bank details are hidden by default. Use <strong>Show PAN and bank details</strong> to see them. Each view is recorded.
              </Note>
              <KeyValue
                cols={2}
                items={[
                  { k: "Masked PAN", v: <Code>{u.doerProfile.maskedPan ? `*****${u.doerProfile.maskedPan.slice(-4)}` : "Not submitted"}</Code> },
                  { k: "Masked payout", v: <Code>{u.doerProfile.maskedBankOrUpi ?? "Not set"}</Code> },
                ]}
              />
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Recent projects" sub={`${d.projects.length} shown`}>
          {d.projects.length === 0 ? (
            <p className="text-sm text-pos-ink/55">No linked projects.</p>
          ) : (
            <ul className="divide-y divide-pos-line/70 text-xs">
              {d.projects.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link to={`/ledger/${p.id}`} className="font-semibold text-pos-accent hover:underline">
                      {p.code}
                    </Link>
                    <p className="truncate text-pos-ink/70">{p.title}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusPill status={p.status} />
                    <Money amount={p.quoteAmountInr} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Ban history & audit excerpts">
          <div className="space-y-4 text-xs">
            <div>
              <p className="font-semibold text-pos-ink">Moderation / Ban history ({d.bans.length})</p>
              {d.bans.length === 0 ? (
                <p className="mt-1 text-pos-ink/55">No moderation history.</p>
              ) : (
                d.bans.map((b) => (
                  <p key={b.id} className="mt-1 rounded bg-pos-muted px-3 py-2">
                    <strong>{b.action}</strong> by {b.actorName} on {formatIstDateTime(b.createdAt)}: {b.reason}
                  </p>
                ))
              )}
            </div>
            <div>
              <p className="font-semibold text-pos-ink">Audit trail ({d.auditExcerpts.length})</p>
              {d.auditExcerpts.length === 0 ? (
                <p className="mt-1 text-pos-ink/55">No direct audit events.</p>
              ) : (
                d.auditExcerpts.slice(0, 8).map((a) => (
                  <p key={a.id} className="mt-1 text-pos-ink/75">
                    <Code>{a.action}</Code> by {a.actor.name} ({formatIstDateTime(a.at)})
                  </p>
                ))
              )}
            </div>
          </div>
        </Panel>
      </div>

      {/* Unmask PII Reason Dialog */}
      <Dialog open={piiOpen} onOpenChange={setPiiOpen}>
        <DialogContent
          title="Show PAN and bank details"
          description="Say why you need them. Your name, the reason and the time go in the audit log."
          footer={
            <>
              <Button variant="outline" onClick={() => setPiiOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="pii-reason-form" variant="primary" loading={unmaskMutation.isPending}>
                Show details
              </Button>
            </>
          }
        >
          <form id="pii-reason-form" onSubmit={submitUnmask} className="space-y-4">
            <Field label="Why do you need these details?" required error={piiError}>
              {({ id }) => (
                <Textarea
                  id={id}
                  required
                  placeholder="For example: investigating TDS 26Q discrepancy or payout failure."
                  value={piiReason}
                  onChange={(e) => setPiiReason(e.target.value)}
                />
              )}
            </Field>
          </form>
        </DialogContent>
      </Dialog>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel="see PAN and bank details"
        onVerified={() => unmaskMutation.mutate()}
      />
    </div>
  );
}
