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
          <div className="skeleton h-28 rounded-[14px]" />
          <div className="skeleton h-28 rounded-[14px]" />
          <div className="skeleton h-28 rounded-[14px]" />
          <div className="skeleton h-28 rounded-[14px]" />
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
        back={{ to: "/ledger", label: "Projects" }}
        kicker={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Code className="font-semibold text-pos-ink">{p.code}</Code>
            <StatusPill status={p.status} />
            <UrgencyPill urgency={p.urgency} hideStandard />
          </span>
        }
        title={p.title}
        sub={
          <>
            <CategoryBadge category={p.category} className="mr-2 align-middle" />
            Client {p.clientName}. Supervisor {p.supervisorName ?? "not assigned"}. QQD {p.qqdName ?? "pending"}.
          </>
        }
      />

      {p.stalled ? (
        <Note tone="warning">
          Stalled: this project is not in any queue, so nobody owns it.
        </Note>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Client quote" tone="ink" value={<Money amount={p.quoteAmountInr} />} foot={p.paidInr > 0 ? "Paid" : "Unpaid"} />
        <StatTile label="Doer cost" tone="plain" value={<Money amount={p.doerCostInr} />} foot={`${d.doers.length} doers`} />
        <StatTile label="Supervisor share (33%)" tone="plain" value={<Money amount={p.supervisorShareInr} />} foot={p.supervisorName ?? "Unassigned"} />
        <StatTile label="Fees and refunds" tone="plain" value={<Money amount={p.gatewayFeeInr + p.refundedInr + p.creditsRedeemedInr + p.chargebackInr} />} foot="Incl. credits" />
        <StatTile
          label="Margin"
          tone={p.marginInr > 0 ? "mint" : "plain"}
          value={<Money amount={p.marginInr} />}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Panel title="Summary">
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

        <Panel title="Quote history">
          {d.quotes.length === 0 ? (
            <p className="text-[14px] text-pos-ink/55">No quote issued yet.</p>
          ) : (
            <ul className="space-y-2.5 text-[14px]">
              {d.quotes.map((q) => (
                <li key={q.id} className="rounded-[10px] border border-pos-line bg-pos-muted/40 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-pos-ink">Version {q.version}</span>
                    <Money amount={q.amountInrPaise} />
                  </div>
                  <p className="mt-1 text-[13px] text-pos-ink/60">
                    {q.setByName}, {formatIstDateTime(q.setAt)}. {q.deliveryDurationHours}h to deliver.
                  </p>
                  {q.note ? <p className="mt-1 text-[13px] text-pos-ink/75">{q.note}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Doers, Payouts, TDS */}
      <Panel title="Doers and TDS" flush>
        {d.doers.length === 0 ? (
          <p className="p-5 text-[14px] text-pos-ink/55">No doer assigned to this project yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="pos-table w-full min-w-[560px] border-separate border-spacing-0 text-[14px]">
              <thead>
                <tr>
                  <th className="px-4 py-2.5 text-left">Doer</th>
                  <th className="px-4 py-2.5 text-left">Level at offer</th>
                  <th className="px-4 py-2.5 text-left">Status</th>
                  <th className="px-4 py-2.5 text-right">Gross</th>
                  <th className="px-4 py-2.5 text-right">TDS (194J)</th>
                  <th className="px-4 py-2.5 text-right">Net payout</th>
                  <th className="px-4 py-2.5 text-left">Payout status</th>
                </tr>
              </thead>
              <tbody className="[&_td]:border-b [&_td]:border-pos-line/60">
                {d.doers.map((alloc) => (
                  <tr key={alloc.id}>
                    <td className="px-4 py-3">
                      <Link to={`/people/${alloc.doerId}`} className="font-semibold text-pos-accent hover:underline">
                        {alloc.doerName}
                      </Link>
                      <span className="ml-2 ident text-pos-ink/60">{alloc.doerCode}</span>
                    </td>
                    <td className="px-4 py-3">Level {alloc.levelAtOffer}</td>
                    <td className="px-4 py-3">
                      <span className="capitalize text-pos-ink/80">{alloc.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right"><Money amount={alloc.payoutAmountInr} /></td>
                    <td className="px-4 py-3 text-right"><Money amount={alloc.tdsAmountInr} /></td>
                    <td className="px-4 py-3 text-right"><Money amount={alloc.netPayoutInr} /></td>
                    <td className="px-4 py-3">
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
        <Panel title="Transactions" flush>
          {d.transactions.length === 0 ? (
            <p className="p-5 text-[14px] text-pos-ink/55">No financial transactions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="pos-table w-full min-w-[560px] border-separate border-spacing-0 text-[14px]">
                <thead>
                  <tr>
                    <th className="px-4 py-2.5 text-left">Time (IST)</th>
                    <th className="px-4 py-2.5 text-left">Type</th>
                    <th className="px-4 py-2.5 text-left">Memo</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:border-b [&_td]:border-pos-line/60">
                  {d.transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-pos-ink/65">{formatIstDateTime(tx.createdAt)}</td>
                      <td className="px-4 py-3">
                        <span className="whitespace-nowrap text-pos-ink/85">{txTypeLabel(tx.type)}</span>
                      </td>
                      <td className="px-4 py-3 text-pos-ink/80">{tx.memo}</td>
                      <td className="px-4 py-3 text-right"><Money amount={tx.inrEquivalentPaise} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Invoices and reserve">
          <div className="space-y-3 text-[13px]">
            {d.invoices.map((inv) => (
              <div key={inv.id} className="rounded-[10px] border border-pos-line p-3">
                <div className="flex items-center justify-between">
                  <Code className="font-semibold text-pos-ink">{inv.number}</Code>
                  <span className="text-pos-ink/65">{humanizeCode(inv.type)}</span>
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
                <p className="mt-1 text-[13px] text-pos-ink/55">Release scheduled: {formatIstDateTime(d.reserve.releaseAt)}</p>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>

      {/* Payouts and refunds: status, UTR, who executed, who recommended and decided. */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Payouts" flush>
          {d.payouts.length === 0 ? (
            <p className="p-5 text-[14px] text-pos-ink/55">No payouts yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="pos-table w-full min-w-[560px] border-separate border-spacing-0 text-[14px]">
                <thead>
                  <tr>
                    <th className="px-4 py-2.5 text-left">Recipient</th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                    <th className="px-4 py-2.5 text-right">Gross</th>
                    <th className="px-4 py-2.5 text-right">TDS</th>
                    <th className="px-4 py-2.5 text-right">Net</th>
                    <th className="px-4 py-2.5 text-left">UTR</th>
                    <th className="px-4 py-2.5 text-left">Sent by</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:border-b [&_td]:border-pos-line/60">
                  {d.payouts.map((po) => (
                    <tr key={po.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-pos-ink">{po.recipientName}</p>
                        <p className="text-pos-ink/55">
                          {PAYOUT_KIND_LABEL[po.kind] ?? humanizeCode(po.kind)}
                          {po.recipientCode ? ` | ${po.recipientCode}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Pill tone={po.status === "processed" ? "success" : po.status === "failed" ? "danger" : "warning"} dot={false}>
                          {PAYOUT_STATUS_LABEL[po.status] ?? humanizeCode(po.status)}
                        </Pill>
                        {po.processedAt ? <p className="mt-1 text-pos-ink/55">{formatIstDateTime(po.processedAt)}</p> : null}
                      </td>
                      <td className="px-4 py-3 text-right"><Money amount={po.grossPaise} /></td>
                      <td className="px-4 py-3 text-right"><Money amount={po.tdsPaise} /></td>
                      <td className="px-4 py-3 text-right"><Money amount={po.netPaise} /></td>
                      <td className="px-4 py-3">{po.utr ? <Code>{po.utr}</Code> : <span className="text-pos-ink/45">None yet</span>}</td>
                      <td className="px-4 py-3 text-pos-ink/75">{po.executedByName ?? "Not sent"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Refunds" flush>
          {d.refunds.length === 0 ? (
            <p className="p-5 text-[14px] text-pos-ink/55">No refunds.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="pos-table w-full min-w-[560px] border-separate border-spacing-0 text-[14px]">
                <thead>
                  <tr>
                    <th className="px-4 py-2.5 text-left">Refund</th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5 text-left">Recommended by</th>
                    <th className="px-4 py-2.5 text-left">Decided by</th>
                  </tr>
                </thead>
                <tbody className="[&_td]:border-b [&_td]:border-pos-line/60">
                  {d.refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-pos-ink">{r.kind === "FULL" ? "Full refund" : "Part refund"}</p>
                        <p className="text-pos-ink/55">{r.reason}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Pill tone={r.status === "processed" ? "success" : r.status === "failed" || r.status === "rejected" ? "danger" : "warning"} dot={false}>
                          {REFUND_STATUS_LABEL[r.status] ?? humanizeCode(r.status)}
                        </Pill>
                        {r.processedAt ? <p className="mt-1 text-pos-ink/55">{formatIstDateTime(r.processedAt)}</p> : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Money amount={r.inrEquivalentPaise} />
                        {r.gatewayFeeRetainedInr > 0 ? (
                          <p className="text-pos-ink/55">
                            Fee kept <Money amount={r.gatewayFeeRetainedInr} />
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-pos-ink/75">{r.recommendedByName}</td>
                      <td className="px-4 py-3 text-pos-ink/75">{r.decidedByName ?? "Waiting"}</td>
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
        <Panel title="Timeline">
          <ol className="space-y-3 text-[14px]">
            {d.events.map((ev) => (
              <li key={ev.id} className="flex flex-col gap-0.5 border-b border-pos-line/60 pb-2.5 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <div>
                  <p className="font-semibold text-pos-ink">{ev.title}</p>
                  <p className="text-pos-ink/70">{ev.detail}</p>
                </div>
                <span className="shrink-0 text-pos-ink/50">{formatIstDateTime(ev.at)}</span>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title="Flags, tickets and ratings">
          <div className="space-y-4 text-[13px]">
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
