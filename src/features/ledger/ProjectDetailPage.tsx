import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchLedgerProjectDetail } from "@/api/admin";
import { ErrorState, KeyValue, Money, Note, PageHeader, Panel, StatTile } from "@/components/admin/kit";
import { CategoryBadge, Code, Pill, StatusPill, UrgencyPill } from "@/components/admin/pills";
import { humanizeCode } from "@/lib/config";
import { formatIstDateTime } from "@/lib/datetime";
import {
  PAYOUT_KIND_LABEL,
  PAYOUT_STATUS_LABEL,
  REFUND_STATUS_LABEL,
  auditActionLabel,
  txTypeLabel,
} from "@/lib/labels";

export default function ProjectDetailPage() {
  const { projectId = "" } = useParams();

  const detailQuery = useQuery({
    queryKey: ["admin", "ledger", projectId],
    queryFn: () => fetchLedgerProjectDetail(projectId),
    enabled: Boolean(projectId),
  });

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="skeleton h-9 w-80" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="skeleton h-36 rounded-[14px]" />
          <div className="skeleton h-36 rounded-[14px]" />
          <div className="skeleton h-36 rounded-[14px]" />
          <div className="skeleton h-36 rounded-[14px]" />
        </div>
        <div className="skeleton h-72 rounded-[14px]" />
      </div>
    );
  }

  if (detailQuery.error || !detailQuery.data) {
    return <ErrorState error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />;
  }

  const d = detailQuery.data;
  const p = d.project;

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ to: "/ledger", label: "Back to projects ledger" }}
        kicker={
          <span className="inline-flex items-center gap-2">
            <Code className="font-semibold text-pos-ink">{p.code}</Code>
            <CategoryBadge category={p.category} />
            <StatusPill status={p.status} />
            <UrgencyPill urgency={p.urgency} />
          </span>
        }
        title={p.title}
        sub={`Client: ${p.clientName} | Supervisor: ${p.supervisorName ?? "Unassigned"} | QQD: ${p.qqdName ?? "Pending"}`}
      />

      {p.stalled ? (
        <Note tone="warning">
          This project isn't in any work queue, so nobody owns it right now. It is marked as stalled.
        </Note>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Client quote" tone="ink" value={<Money amount={p.quoteAmountInr} />} foot={`Paid: ${p.paidInr > 0 ? "Captured" : "Unpaid"}`} />
        <StatTile label="Doer cost" tone="plain" value={<Money amount={p.doerCostInr} />} foot={`${d.doers.length} doer allocation(s)`} />
        <StatTile label="Supervisor share (33%)" tone="plain" value={<Money amount={p.supervisorShareInr} />} foot={p.supervisorName ?? "Unassigned"} />
        <StatTile label="Fees, refunds & credits" tone="plain" value={<Money amount={p.gatewayFeeInr + p.refundedInr + p.creditsRedeemedInr + p.chargebackInr} />} foot="Gateway + refund + credits" />
        <StatTile
          label="Realized margin"
          tone={p.marginInr > 0 ? "mint" : "plain"}
          value={<Money amount={p.marginInr} />}
          foot="Read-only ledger calculation"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Panel title="Lifecycle & money summary">
          <KeyValue
            cols={3}
            items={[
              {
                k: "Client",
                v: (
                  <Link to={`/people/${p.clientId}`} className="font-semibold text-pos-accent hover:underline">
                    {p.clientName}
                  </Link>
                ),
              },
              {
                k: "Supervisor",
                v: p.supervisorId ? (
                  <Link to={`/people/${p.supervisorId}`} className="font-semibold text-pos-accent hover:underline">
                    {p.supervisorName}
                  </Link>
                ) : (
                  "Unassigned"
                ),
              },
              { k: "Acquisition source", v: p.acquisitionSource },
              { k: "Created (IST)", v: formatIstDateTime(p.createdAt) },
              { k: "Paid (IST)", v: p.paidAt ? formatIstDateTime(p.paidAt) : "Not paid" },
              { k: "Approved (IST)", v: p.approvedAt ? formatIstDateTime(p.approvedAt) : "Not approved" },
              { k: "Credits redeemed", v: <Money amount={p.creditsRedeemedInr} /> },
              { k: "Gateway fee", v: <Money amount={p.gatewayFeeInr} /> },
              { k: "Chargeback reserve", v: d.reserve ? <Money amount={d.reserve.amountInr} /> : "None held" },
              ...(p.quoteCurrency !== "INR" && p.quoteAmountMinor !== null
                ? [
                    {
                      k: "Original quote currency",
                      v: <Money amount={p.quoteAmountMinor} currency={p.quoteCurrency} />,
                    },
                  ]
                : []),
            ]}
          />
        </Panel>

        <Panel title="Quote history" sub={`${d.quotes.length} version(s)`}>
          {d.quotes.length === 0 ? (
            <p className="text-sm text-pos-ink/55">No quote issued yet.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {d.quotes.map((q) => (
                <li key={q.id} className="rounded-[10px] border border-pos-line bg-pos-muted/40 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-pos-ink">Version {q.version}</span>
                    <Money amount={q.amountInrPaise} />
                  </div>
                  <p className="mt-1 text-xs text-pos-ink/60">
                    Set by {q.setByName} on {formatIstDateTime(q.setAt)} ({q.deliveryDurationHours}h delivery window)
                  </p>
                  {q.note ? <p className="mt-1 text-xs text-pos-ink/75">{q.note}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Doers, Payouts, TDS */}
      <Panel title="Doer allocations and TDS" sub={`${d.doers.length} assignment(s)`} flush>
        {d.doers.length === 0 ? (
          <p className="p-5 text-sm text-pos-ink/55">No doer assigned to this project yet.</p>
        ) : (
          <div className="overflow-x-auto px-4 pb-4 pt-2">
            <table className="pos-table w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr>
                  <th className="px-3 py-2 text-left">Doer</th>
                  <th className="px-3 py-2 text-left">Level at offer</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">TDS (194J)</th>
                  <th className="px-3 py-2 text-right">Net payout</th>
                  <th className="px-3 py-2 text-left">Payout status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pos-line">
                {d.doers.map((alloc) => (
                  <tr key={alloc.id}>
                    <td className="px-3 py-2.5">
                      <Link to={`/people/${alloc.doerId}`} className="font-semibold text-pos-accent hover:underline">
                        {alloc.doerName}
                      </Link>
                      <span className="ml-2 ident text-pos-ink/60">{alloc.doerCode}</span>
                    </td>
                    <td className="px-3 py-2.5">Level {alloc.levelAtOffer}</td>
                    <td className="px-3 py-2.5">
                      <Pill tone={alloc.status === "completed" || alloc.status === "accepted" ? "success" : "neutral"} dot={false}>
                        {alloc.status}
                      </Pill>
                    </td>
                    <td className="px-3 py-2.5 text-right"><Money amount={alloc.payoutAmountInr} /></td>
                    <td className="px-3 py-2.5 text-right"><Money amount={alloc.tdsAmountInr} /></td>
                    <td className="px-3 py-2.5 text-right"><Money amount={alloc.netPayoutInr} /></td>
                    <td className="px-3 py-2.5">
                      <Pill tone={alloc.payoutStatus === "paid" ? "success" : alloc.payoutStatus === "failed" ? "danger" : "info"} dot={false}>
                        {alloc.payoutStatus}
                      </Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Transactions & Invoices */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <Panel title="Transactions" sub="Every money movement on this project" flush>
          {d.transactions.length === 0 ? (
            <p className="p-5 text-sm text-pos-ink/55">No financial transactions yet.</p>
          ) : (
            <div className="overflow-x-auto px-4 pb-4 pt-2">
              <table className="pos-table w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr>
                    <th className="px-3 py-2 text-left">Time (IST)</th>
                    <th className="px-3 py-2 text-left">Type</th>
                    <th className="px-3 py-2 text-left">Memo</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pos-line">
                  {d.transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="whitespace-nowrap px-3 py-2.5 text-pos-ink/65">{formatIstDateTime(tx.createdAt)}</td>
                      <td className="px-3 py-2.5">
                        <Pill tone={tx.direction === "IN" ? "success" : tx.direction === "OUT" ? "warning" : "neutral"} dot={false}>
                          {txTypeLabel(tx.type)}
                        </Pill>
                      </td>
                      <td className="px-3 py-2.5 text-pos-ink/80">{tx.memo}</td>
                      <td className="px-3 py-2.5 text-right"><Money amount={tx.inrEquivalentPaise} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Invoices, credit notes & reserve">
          <div className="space-y-3 text-xs">
            {d.invoices.map((inv) => (
              <div key={inv.id} className="rounded-[10px] border border-pos-line p-3">
                <div className="flex items-center justify-between">
                  <Code className="font-semibold text-pos-ink">{inv.number}</Code>
                  <Pill tone={inv.type === "CREDIT_NOTE" ? "warning" : "info"} dot={false}>{humanizeCode(inv.type)}</Pill>
                </div>
                <div className="mt-1 flex justify-between text-pos-ink/65">
                  <span>FY {inv.financialYear}</span>
                  <Money amount={inv.totalInrPaise} />
                </div>
              </div>
            ))}
            {d.invoices.length === 0 ? <p className="text-pos-ink/55">No invoice issued yet.</p> : null}

            {d.reserve ? (
              <div className="rounded-[10px] bg-pos-muted p-3">
                <p className="font-semibold text-pos-ink">90-day chargeback reserve</p>
                <div className="mt-1 flex items-center justify-between">
                  <Money amount={d.reserve.amountInr} />
                  <Pill tone={d.reserve.status === "RELEASED" ? "success" : "info"} dot={false}>{humanizeCode(d.reserve.status)}</Pill>
                </div>
                <p className="mt-1 text-[11px] text-pos-ink/55">Release scheduled: {formatIstDateTime(d.reserve.releaseAt)}</p>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>

      {/* Payouts and refunds: status, UTR, who executed, who recommended and decided. */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Payouts" sub={`${d.payouts.length} on this project`} flush>
          {d.payouts.length === 0 ? (
            <p className="p-5 text-sm text-pos-ink/55">No payouts yet.</p>
          ) : (
            <div className="overflow-x-auto px-4 pb-4 pt-2">
              <table className="pos-table w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr>
                    <th className="px-3 py-2 text-left">Recipient</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-right">Gross</th>
                    <th className="px-3 py-2 text-right">TDS</th>
                    <th className="px-3 py-2 text-right">Net</th>
                    <th className="px-3 py-2 text-left">UTR</th>
                    <th className="px-3 py-2 text-left">Sent by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pos-line">
                  {d.payouts.map((po) => (
                    <tr key={po.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-pos-ink">{po.recipientName}</p>
                        <p className="text-pos-ink/55">
                          {PAYOUT_KIND_LABEL[po.kind] ?? humanizeCode(po.kind)}
                          {po.recipientCode ? ` | ${po.recipientCode}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <Pill tone={po.status === "processed" ? "success" : po.status === "failed" ? "danger" : "warning"} dot={false}>
                          {PAYOUT_STATUS_LABEL[po.status] ?? humanizeCode(po.status)}
                        </Pill>
                        {po.processedAt ? <p className="mt-1 text-pos-ink/55">{formatIstDateTime(po.processedAt)}</p> : null}
                      </td>
                      <td className="px-3 py-2.5 text-right"><Money amount={po.grossPaise} /></td>
                      <td className="px-3 py-2.5 text-right"><Money amount={po.tdsPaise} /></td>
                      <td className="px-3 py-2.5 text-right"><Money amount={po.netPaise} /></td>
                      <td className="px-3 py-2.5">{po.utr ? <Code>{po.utr}</Code> : <span className="text-pos-ink/45">None yet</span>}</td>
                      <td className="px-3 py-2.5 text-pos-ink/75">{po.executedByName ?? "Not sent"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Refunds" sub={`${d.refunds.length} on this project`} flush>
          {d.refunds.length === 0 ? (
            <p className="p-5 text-sm text-pos-ink/55">No refunds.</p>
          ) : (
            <div className="overflow-x-auto px-4 pb-4 pt-2">
              <table className="pos-table w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr>
                    <th className="px-3 py-2 text-left">Refund</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-left">Recommended by</th>
                    <th className="px-3 py-2 text-left">Decided by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pos-line">
                  {d.refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-pos-ink">{r.kind === "FULL" ? "Full refund" : "Part refund"}</p>
                        <p className="text-pos-ink/55">{r.reason}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <Pill tone={r.status === "processed" ? "success" : r.status === "failed" || r.status === "rejected" ? "danger" : "warning"} dot={false}>
                          {REFUND_STATUS_LABEL[r.status] ?? humanizeCode(r.status)}
                        </Pill>
                        {r.processedAt ? <p className="mt-1 text-pos-ink/55">{formatIstDateTime(r.processedAt)}</p> : null}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Money amount={r.inrEquivalentPaise} />
                        {r.gatewayFeeRetainedInr > 0 ? (
                          <p className="text-pos-ink/55">
                            Fee kept <Money amount={r.gatewayFeeRetainedInr} />
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-pos-ink/75">{r.recommendedByName}</td>
                      <td className="px-3 py-2.5 text-pos-ink/75">{r.decidedByName ?? "Waiting"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      {/* Timeline, Flags, Tickets, Ratings, Audit */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Lifecycle timeline">
          <ol className="space-y-3 text-xs">
            {d.events.map((ev) => (
              <li key={ev.id} className="flex items-start justify-between gap-3 border-b border-pos-line/60 pb-2.5 last:border-b-0">
                <div>
                  <p className="font-semibold text-pos-ink">{ev.title}</p>
                  <p className="text-pos-ink/70">{ev.detail}</p>
                </div>
                <span className="shrink-0 text-pos-ink/50">{formatIstDateTime(ev.at)}</span>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title="Flags, tickets, ratings & project audit">
          <div className="space-y-4 text-xs">
            <div>
              <p className="font-semibold text-pos-ink">Flags ({d.flags.length})</p>
              {d.flags.length === 0 ? (
                <p className="mt-1 text-pos-ink/55">No flags raised.</p>
              ) : (
                d.flags.map((f) => (
                  <p key={f.id} className="mt-1 rounded bg-warning-bg px-2.5 py-1.5 text-warning-ink">
                    {f.reason}: {f.detail}
                  </p>
                ))
              )}
            </div>
            <div>
              <p className="font-semibold text-pos-ink">Support tickets ({d.tickets.length})</p>
              {d.tickets.length === 0 ? (
                <p className="mt-1 text-pos-ink/55">No linked tickets.</p>
              ) : (
                d.tickets.map((t) => (
                  <p key={t.id} className="mt-1 rounded bg-pos-muted px-2.5 py-1.5">
                    <Code>{t.reference}</Code> {t.category} ({t.status})
                  </p>
                ))
              )}
            </div>
            <div>
              <p className="font-semibold text-pos-ink">Ratings ({d.ratings.length})</p>
              {d.ratings.length === 0 ? (
                <p className="mt-1 text-pos-ink/55">No ratings recorded.</p>
              ) : (
                d.ratings.map((r) => (
                  <p key={r.id} className="mt-1 text-pos-ink/75">
                    {r.raterRole} rated {r.subjectName}: {r.stars}/5 {r.comment ? `(${r.comment})` : ""}
                  </p>
                ))
              )}
            </div>
            <div>
              <p className="font-semibold text-pos-ink">Audit entries ({d.audit.length})</p>
              {d.audit.length === 0 ? (
                <p className="mt-1 text-pos-ink/55">No project-level audit events.</p>
              ) : (
                d.audit.map((a) => (
                  <p key={a.id} className="mt-1 text-pos-ink/75">
                    <strong className="font-medium text-pos-ink">{auditActionLabel(a.action)}</strong> by {a.actor.name} on{" "}
                    {formatIstDateTime(a.at)}
                  </p>
                ))
              )}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
