import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { pollExportJob, startExportJob } from "@/api/admin";
import { Money, Note, PageHeader, Panel, ProgressBar } from "@/components/admin/kit";
import { Code, Pill } from "@/components/admin/pills";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { DAY, toIstIsoDate } from "@/lib/datetime";
import { toUserError } from "@/lib/user-error";
import { useOperator, useSession } from "@/providers/session";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import type { ExportFormat, ExportJob, ExportType } from "@/types/domain";

const EXPORT_TYPES: { value: ExportType; label: string; hint: string }[] = [
  { value: "ledger", label: "Project ledger", hint: "Full project revenue, payouts, fees, and margins" },
  { value: "tds", label: "TDS (Form 26Q)", hint: "Per doer per quarter with PAN, gross, and 194J TDS" },
  { value: "gst", label: "GST invoices (GSTR-1)", hint: "B2B with GSTIN, B2C, exports, and credit notes" },
  { value: "reconciliation", label: "Razorpay reconciliation", hint: "Razorpay settlements matched against transactions" },
  { value: "payouts", label: "Doer payouts", hint: "All doer and settlement disbursements with UTRs" },
  { value: "invoices", label: "Invoices & credit notes", hint: "Sequential gapless invoice register" },
  { value: "audit", label: "Audit log", hint: "Immutable governance action register" },
];

export default function ExportsPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();

  const [type, setType] = useState<ExportType>("ledger");
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [from, setFrom] = useState(() => toIstIsoDate(Date.now() - 90 * DAY));
  const [to, setTo] = useState(() => toIstIsoDate(Date.now()));
  const [jobs, setJobs] = useState<ExportJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);

  const exportMutation = useMutation({
    mutationFn: () => startExportJob({ type, from, to, format }, operator.id),
    onSuccess: (job) => {
      setJobs((prev) => [job, ...prev]);
      setError(null);
      if (job.containsPii) {
        void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      }
      toast.success(job.status === "ready" ? "Export ready for download." : "Large export job queued.");
    },
    onError: (err) => setError(toUserError(err, "Could not generate export.")),
  });

  // Poll any processing export jobs automatically
  useEffect(() => {
    const active = jobs.filter((j) => j.status !== "ready");
    if (active.length === 0) return;
    const timer = window.setTimeout(async () => {
      for (const j of active) {
        const updated = await pollExportJob(j.exportId);
        setJobs((prev) => prev.map((x) => (x.exportId === j.exportId ? updated : x)));
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [jobs]);

  const triggerExport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!from || !to || from > to) {
      setError("From date must be on or before To date.");
      return;
    }
    setError(null);
    if (type === "tds" && needsStepUpReauth()) {
      setReauthOpen(true);
      return;
    }
    exportMutation.mutate();
  };

  const downloadJob = (job: ExportJob) => {
    const mime = job.format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv;charset=utf-8";
    const blob = new Blob([job.downloadContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = job.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Reconciliation, TDS 26Q, and GST compliance"
        title="Financial exports"
        sub="Generate CSV or XLSX extracts reconciled to P&L totals for the exact selected period."
      />

      {type === "tds" ? (
        <Note tone="warning">
          TDS exports include PAN numbers for Form 26Q filing and are automatically logged as a PII export in the audit log.
        </Note>
      ) : null}

      <Panel title="Create export" sub="Large ranges execute asynchronously with progress tracking">
        <form onSubmit={triggerExport} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[1.4fr_0.9fr_1fr_1fr_auto]">
          <Field label="Export type" required>
            {() => (
              <Select
                aria-label="Export type"
                value={type}
                onChange={setType}
                options={EXPORT_TYPES}
              />
            )}
          </Field>
          <Field label="Format" required>
            {() => (
              <Select
                aria-label="Export format"
                value={format}
                onChange={setFormat}
                options={[
                  { value: "csv", label: "CSV (.csv)" },
                  { value: "xlsx", label: "Excel (.xlsx)" },
                ]}
              />
            )}
          </Field>
          <Field label="From date" required>
            {({ id }) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
          </Field>
          <Field label="To date" required error={error}>
            {({ id }) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
          </Field>
          <Button type="submit" variant="primary" loading={exportMutation.isPending} className="sm:col-span-2 lg:col-span-4 xl:col-span-1">
            <FileSpreadsheet className="h-4 w-4" /> Generate export
          </Button>
        </form>
      </Panel>

      <Panel title="Generated exports" sub={`${jobs.length} export job(s) in this session`}>
        {jobs.length === 0 ? (
          <p className="py-8 text-center text-sm text-pos-ink/55">
            Select an export type and date range above to generate a reconciled file.
          </p>
        ) : (
          <ul className="space-y-3">
            {jobs.map((job) => (
              <li
                key={job.exportId}
                className="flex flex-col justify-between gap-4 rounded-[12px] border border-pos-line bg-pos-muted/40 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Code className="font-semibold text-pos-ink">{job.filename}</Code>
                    <Pill tone={job.status === "ready" ? "success" : "info"} dot={false}>
                      {job.status === "ready" ? "Ready" : "Processing"}
                    </Pill>
                    {job.containsPii ? (
                      <Pill tone="warning" dot={false}>
                        PII audited
                      </Pill>
                    ) : null}
                  </div>
                  <p className="text-xs text-pos-ink/65">
                    {job.rowCount} rows | Period {job.from} to {job.to}
                    {job.reconciledTotalInr !== null ? (
                      <>
                        {" "}
                        | Reconciled total: <Money amount={job.reconciledTotalInr} />
                      </>
                    ) : null}
                  </p>
                  {job.status !== "ready" ? <ProgressBar value={job.progressPct} /> : null}
                </div>

                {job.status === "ready" ? (
                  <Button size="sm" variant="mint" onClick={() => downloadJob(job)}>
                    <Download className="h-4 w-4" /> Download
                  </Button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-pos-ink/60">
                    <Loader2 className="h-4 w-4 animate-spin" /> Preparing...
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex items-center gap-2 text-xs text-pos-ink/55">
          <CheckCircle2 className="h-4 w-4 text-pos-green" />
          <span>Ledger and reconciliation totals match P&L totals for identical date windows.</span>
        </div>
      </Panel>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel="Export TDS report containing PAN"
        onVerified={() => exportMutation.mutate()}
      />
    </div>
  );
}
