import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { fetchPnlReport, pollExportJob, startExportJob } from "@/api/admin";
import { Money, Note, PageHeader, Panel } from "@/components/admin/kit";
import { Code, Pill } from "@/components/admin/pills";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { DAY, toIstIsoDate } from "@/lib/datetime";
import { saveBlob } from "@/lib/export-file";
import { safeExternalHref } from "@/lib/safe-url";
import { toUserError } from "@/lib/user-error";
import { useOperator, useSession } from "@/providers/session";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import type { ExportFormat, ExportType } from "@/types/domain";

const EXPORT_TYPES: { value: ExportType; label: string; hint: string }[] = [
  { value: "ledger", label: "Project ledger", hint: "Revenue, payouts, fees and margin per project" },
  { value: "tds", label: "TDS for Form 26Q", hint: "One row per doer per quarter, with PAN" },
  { value: "gst", label: "GST invoices (GSTR-1)", hint: "B2B with GSTIN, B2C and exports" },
  { value: "reconciliation", label: "Razorpay reconciliation", hint: "Captured payments matched to transactions" },
  { value: "payouts", label: "Payouts", hint: "Doer and supervisor payouts with UTRs" },
  { value: "invoices", label: "Invoices and credit notes", hint: "Invoice register" },
  { value: "audit", label: "Audit log", hint: "Every privileged action in the period" },
];

const RECONCILES_TO_PNL = new Set<ExportType>(["ledger", "reconciliation"]);

interface SessionExport {
  id: string;
  type: ExportType;
  format: ExportFormat;
  from: string;
  to: string;
  filename: string;
  state: "processing" | "ready" | "failed";
  blob?: Blob;
  url?: string;
  expiresAt?: string | null;
  error?: string;
}

export default function ExportsPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();

  const [type, setType] = useState<ExportType>("ledger");
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [from, setFrom] = useState(() => toIstIsoDate(Date.now() - 90 * DAY));
  const [to, setTo] = useState(() => toIstIsoDate(Date.now()));
  const [exportsList, setExportsList] = useState<SessionExport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const seq = useRef(0);

  const invalidRange = !from || !to || from > to;

  // AX-008: ledger and reconciliation totals equal AX-002 for the same period, so show P&L beside them.
  const pnlQuery = useQuery({
    queryKey: ["admin", "pnl", { from, to, groupBy: "category" }],
    queryFn: () => fetchPnlReport({ from, to, groupBy: "category" }),
    enabled: RECONCILES_TO_PNL.has(type) && !invalidRange,
  });

  const exportMutation = useMutation({
    mutationFn: (vars: { type: ExportType; format: ExportFormat; from: string; to: string }) =>
      startExportJob(vars, operator.id),
    onSuccess: (result, vars) => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      seq.current += 1;
      const base = { type: vars.type, format: vars.format, from: vars.from, to: vars.to };
      if (result.kind === "file") {
        setExportsList((prev) => [
          { ...base, id: `file-${seq.current}`, filename: result.filename, state: "ready", blob: result.blob },
          ...prev,
        ]);
        saveBlob(result.blob, result.filename);
        toast.success("Export downloaded.");
      } else {
        setExportsList((prev) => [
          {
            ...base,
            id: result.exportId,
            filename: `assignx-${vars.type}-${vars.from}-to-${vars.to}.${vars.format}`,
            state: "processing",
          },
          ...prev,
        ]);
        toast.success("This range is large. The file is being prepared.");
      }
    },
    onError: (err) => setError(toUserError(err, "Could not create the export.")),
  });

  // Poll jobs (AX-008 `GET /exports/jobs/:id`). A failed poll marks that export failed instead of looping.
  const processingIds = exportsList
    .filter((e) => e.state === "processing")
    .map((e) => e.id)
    .join(",");
  useEffect(() => {
    if (!processingIds) return;
    const ids = processingIds.split(",");
    const timer = window.setTimeout(async () => {
      for (const id of ids) {
        try {
          const status = await pollExportJob(id);
          const s = String(status?.status ?? "").toLowerCase();
          const href = status?.url ? (status.url.startsWith("blob:") ? status.url : safeExternalHref(status.url)) : null;
          if (href) {
            setExportsList((prev) =>
              prev.map((e) => (e.id === id ? { ...e, state: "ready", url: href, expiresAt: status.expiresAt } : e)),
            );
          } else if (status?.url) {
            setExportsList((prev) =>
              prev.map((e) => (e.id === id ? { ...e, state: "failed", error: "The download link isn't a secure address." } : e)),
            );
          } else if (/fail|error|expired|cancel/.test(s)) {
            setExportsList((prev) =>
              prev.map((e) => (e.id === id ? { ...e, state: "failed", error: "The server couldn't build this file." } : e)),
            );
          }
        } catch (err) {
          setExportsList((prev) =>
            prev.map((e) => (e.id === id ? { ...e, state: "failed", error: toUserError(err, "Could not check this export.") } : e)),
          );
        }
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [processingIds]);

  const run = () => exportMutation.mutate({ type, format, from, to });

  const triggerExport = (e: React.FormEvent) => {
    e.preventDefault();
    if (invalidRange) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setError(null);
    if (type === "tds" && needsStepUpReauth()) {
      setReauthOpen(true);
      return;
    }
    run();
  };

  const download = (item: SessionExport) => {
    if (item.blob) {
      saveBlob(item.blob, item.filename);
      return;
    }
    if (item.url) {
      const link = document.createElement("a");
      link.href = item.url;
      link.download = item.filename;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  const pnl = pnlQuery.data?.totals;

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Accounts and tax filing"
        title="Financial exports"
        sub="Download CSV or Excel files for any date range. Dates are Indian Standard Time days."
      />

      {type === "tds" ? (
        <Note tone="warning">
          This file has full PAN numbers for Form 26Q. It needs your authenticator code, and the download is recorded in the audit log.
        </Note>
      ) : null}

      <Panel title="Create export" sub="Small ranges download straight away. Large ones are prepared and appear below.">
        <form
          onSubmit={triggerExport}
          className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[1.4fr_0.9fr_1fr_1fr_auto]"
        >
          <Field label="Export" required hint={EXPORT_TYPES.find((t) => t.value === type)?.hint}>
            {() => <Select aria-label="Export type" value={type} onChange={setType} options={EXPORT_TYPES} />}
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
          <Field label="From" required>
            {({ id }) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
          </Field>
          <Field label="To" required error={error}>
            {({ id }) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
          </Field>
          <Button
            type="submit"
            variant="primary"
            loading={exportMutation.isPending}
            className="sm:col-span-2 lg:col-span-4 xl:col-span-1"
          >
            <FileSpreadsheet className="h-4 w-4" /> Create export
          </Button>
        </form>

        {RECONCILES_TO_PNL.has(type) && pnl ? (
          <p className="mt-4 text-xs text-pos-ink/65">
            P&amp;L for the same dates: net revenue <Money amount={pnl.netRevenue} />, doer cost <Money amount={pnl.doerCost} />,
            payment fees <Money amount={pnl.paymentProcessing} />. The file should add up to these.
          </p>
        ) : null}
      </Panel>

      <Panel title="This session" sub={`${exportsList.length} export${exportsList.length === 1 ? "" : "s"}`}>
        {exportsList.length === 0 ? (
          <p className="py-8 text-center text-sm text-pos-ink/55">Pick an export and a date range above.</p>
        ) : (
          <ul className="space-y-3">
            {exportsList.map((item) => (
              <li
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-[12px] border border-pos-line bg-pos-muted/40 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Code className="font-semibold text-pos-ink">{item.filename}</Code>
                    <Pill tone={item.state === "ready" ? "success" : item.state === "failed" ? "danger" : "info"} dot={false}>
                      {item.state === "ready" ? "Ready" : item.state === "failed" ? "Failed" : "Preparing"}
                    </Pill>
                    {item.type === "tds" ? (
                      <Pill tone="warning" dot={false}>
                        Contains PAN
                      </Pill>
                    ) : null}
                  </div>
                  <p className="text-xs text-pos-ink/65">
                    {item.from} to {item.to}
                    {item.error ? ` | ${item.error}` : ""}
                  </p>
                </div>

                {item.state === "ready" ? (
                  <Button size="sm" variant="mint" onClick={() => download(item)}>
                    <Download className="h-4 w-4" /> Download
                  </Button>
                ) : item.state === "failed" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-danger-ink">
                    <AlertTriangle className="h-4 w-4" /> Create it again
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-pos-ink/60">
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> Preparing
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel="download a TDS file with PAN numbers"
        onVerified={run}
      />
    </div>
  );
}
