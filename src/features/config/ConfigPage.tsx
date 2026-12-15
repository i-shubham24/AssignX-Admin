import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { fetchConfigHistory, fetchConfigs, updateConfigKey } from "@/api/admin";
import { Note, PageHeader, Panel } from "@/components/admin/kit";
import { Code, Pill } from "@/components/admin/pills";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { formatIstDateTime } from "@/lib/datetime";
import { CURRENCIES, minorToMajorString, parseMajorToMinor, type Currency } from "@/lib/money";
import { getErrorStatus, toUserError } from "@/lib/user-error";
import { useOperator, useSession } from "@/providers/session";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import type {
  CategoryConfig,
  ConfigEntry,
  ConfigKey,
  DoerLevelRule,
  RateReferenceRow,
  ReferralConfig,
  ReserveConfig,
  RevenueSplitConfig,
  ScopeBand,
  SlaTargetConfig,
  TdsConfig,
  UrgencyTierConfig,
} from "@/types/domain";

const KEY_TABS: { key: ConfigKey; label: string }[] = [
  { key: "revenue_split", label: "Revenue split" },
  { key: "rate_reference", label: "Rate reference" },
  { key: "doer_levels", label: "Doer levels" },
  { key: "categories", label: "Categories" },
  { key: "referral_amounts", label: "Referrals" },
  { key: "credit_cap_pct", label: "Credit cap" },
  { key: "urgency_tiers", label: "Urgency tiers" },
  { key: "sla_targets", label: "SLA targets" },
  { key: "tds_settings", label: "TDS 194J" },
  { key: "reserve_settings", label: "Reserve" },
];

export default function ConfigPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();
  const isFounder = operator.role === "FOUNDER";

  const [activeKey, setActiveKey] = useState<ConfigKey>("revenue_split");
  const [draft, setDraft] = useState<unknown>(null);
  const [expectedVersion, setExpectedVersion] = useState<number>(1);
  const [reason, setReason] = useState("");
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);

  const configsQuery = useQuery({
    queryKey: ["admin", "config"],
    queryFn: fetchConfigs,
  });

  const historyQuery = useQuery({
    queryKey: ["admin", "config", activeKey, "history"],
    queryFn: () => fetchConfigHistory(activeKey),
    enabled: historyOpen,
  });

  const activeEntry = configsQuery.data?.find((c) => c.key === activeKey);

  useEffect(() => {
    if (activeEntry) {
      setDraft(structuredClone(activeEntry.value));
      setExpectedVersion(activeEntry.version);
      setConflictBanner(null);
      setSaveError(null);
    }
  }, [activeEntry]);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateConfigKey(
        activeKey,
        {
          value: draft as never,
          expectedVersion,
          reason,
        },
        operator.id,
      ),
    onSuccess: (updated: ConfigEntry) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "config"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      setExpectedVersion(updated.version);
      setReason("");
      setConfirmOpen(false);
      setConflictBanner(null);
      setSaveError(null);
      toast.success(`Saved ${updated.label} (v${updated.version}).`);
    },
    onError: (err) => {
      const status = getErrorStatus(err);
      if (status === 409) {
        setConflictBanner("Someone changed this. Reload to see their version.");
      }
      setSaveError(toUserError(err, "Could not save configuration."));
      setConfirmOpen(false);
    },
  });

  const triggerSave = () => {
    setSaveError(null);
    if (activeKey === "revenue_split" && !isFounder) {
      setSaveError("Only the founder can edit the revenue split.");
      return;
    }
    if (reason.trim().length < 3) {
      setSaveError("Enter a short reason before saving.");
      return;
    }
    if (activeKey === "revenue_split") {
      setConfirmOpen(true);
      return;
    }
    saveMutation.mutate();
  };

  const confirmAndSaveSplit = () => {
    if (needsStepUpReauth()) {
      setConfirmOpen(false);
      setReauthOpen(true);
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        kicker="Live business rules without code deploys"
        title="Configuration"
        sub="Every setting is schema-validated, versioned with optimistic concurrency, and recorded in the audit log."
        actions={
          activeEntry ? (
            <Button variant="outline" onClick={() => setHistoryOpen(true)}>
              <History className="h-4 w-4" /> Version history (v{activeEntry.version})
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap gap-1.5 rounded-[14px] bg-pos-muted p-1.5" role="tablist" aria-label="Configuration sections">
        {KEY_TABS.map((t) => {
          const active = t.key === activeKey;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveKey(t.key)}
              className={
                active
                  ? "rounded-full bg-pos-ink px-3.5 py-1.5 text-[12.5px] font-medium text-pos-surface"
                  : "rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-pos-ink/65 hover:text-pos-ink"
              }
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {conflictBanner ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-[12px] border border-danger-dot/40 bg-danger-bg px-4 py-3 text-sm font-medium text-danger-ink"
        >
          <span>{conflictBanner}</span>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              void configsQuery.refetch();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Reload latest
          </Button>
        </div>
      ) : null}

      <Panel
        title={activeEntry?.label ?? "Loading configuration"}
        sub={
          activeEntry
            ? `Version ${activeEntry.version}, last updated ${formatIstDateTime(activeEntry.updatedAt)} by ${activeEntry.updatedByName}`
            : undefined
        }
      >
        {activeEntry && draft !== null ? (
          <div className="space-y-5">
            <p className="text-[13px] text-pos-ink/70">{activeEntry.description}</p>

            {/* 1. Revenue split */}
            {activeKey === "revenue_split" ? (
              <RevenueSplitEditor
                value={draft as RevenueSplitConfig}
                onChange={setDraft}
                disabled={!isFounder}
              />
            ) : null}

            {/* 2. Rate reference */}
            {activeKey === "rate_reference" ? (
              <RateReferenceEditor value={draft as RateReferenceRow[]} onChange={setDraft} />
            ) : null}

            {/* 3. Doer levels */}
            {activeKey === "doer_levels" ? (
              <DoerLevelsEditor value={draft as DoerLevelRule[]} onChange={setDraft} />
            ) : null}

            {/* 4. Categories */}
            {activeKey === "categories" ? (
              <CategoriesEditor value={draft as CategoryConfig[]} onChange={setDraft} />
            ) : null}

            {/* 5. Referral amounts */}
            {activeKey === "referral_amounts" ? (
              <ReferralEditor value={draft as ReferralConfig} onChange={setDraft} />
            ) : null}

            {/* 6. Credit cap */}
            {activeKey === "credit_cap_pct" ? (
              <div className="max-w-xs space-y-2">
                <Field label="Maximum quote paid via credits (%)" hint="Default: 30%">
                  {({ id }) => (
                    <Input
                      id={id}
                      type="number"
                      min={0}
                      max={100}
                      value={String(draft as number)}
                      onChange={(e) => setDraft(Number.parseInt(e.target.value || "0", 10))}
                    />
                  )}
                </Field>
              </div>
            ) : null}

            {/* 7. Urgency tiers */}
            {activeKey === "urgency_tiers" ? (
              <UrgencyEditor value={draft as UrgencyTierConfig[]} onChange={setDraft} />
            ) : null}

            {/* 8. SLA targets */}
            {activeKey === "sla_targets" ? (
              <SlaEditor value={draft as SlaTargetConfig[]} onChange={setDraft} />
            ) : null}

            {/* 9. TDS settings */}
            {activeKey === "tds_settings" ? (
              <TdsEditor value={draft as TdsConfig} onChange={setDraft} />
            ) : null}

            {/* 10. Reserve settings */}
            {activeKey === "reserve_settings" ? (
              <ReserveEditor value={draft as ReserveConfig} onChange={setDraft} />
            ) : null}

            <div className="border-t border-pos-line pt-4">
              <div className="grid grid-cols-[1fr_auto] items-end gap-4">
                <Field label="Reason for change" required error={saveError}>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      placeholder="Explain why this business rule is changing (logged to audit)"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                    />
                  )}
                </Field>
                <Button
                  variant="primary"
                  onClick={triggerSave}
                  loading={saveMutation.isPending}
                  disabled={activeKey === "revenue_split" && !isFounder}
                >
                  <Save className="h-4 w-4" /> Save v{expectedVersion + 1}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="skeleton h-48 w-full rounded-xl" />
        )}
      </Panel>

      {/* Version history dialog */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent
          wide
          title={`Version history: ${activeEntry?.label ?? activeKey}`}
          description="Every configuration save writes an immutable version snapshot."
        >
          {historyQuery.isLoading ? (
            <div className="skeleton h-32 w-full" />
          ) : (historyQuery.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-pos-ink/60">No prior changes recorded for this key yet.</p>
          ) : (
            <ul className="space-y-3">
              {(historyQuery.data ?? []).map((h) => (
                <li key={h.id} className="rounded-[12px] border border-pos-line bg-pos-muted/40 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-pos-ink">
                      v{h.version} by {h.updatedByName}
                    </span>
                    <span className="text-pos-ink/55">{formatIstDateTime(h.updatedAt)}</span>
                  </div>
                  <p className="mt-1 text-pos-ink/80">{h.reason}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <pre className="max-h-36 overflow-auto rounded bg-pos-surface p-2 font-mono text-[11px]">
                      Before: {JSON.stringify(h.beforeValue, null, 2)}
                    </pre>
                    <pre className="max-h-36 overflow-auto rounded bg-pos-surface p-2 font-mono text-[11px]">
                      After: {JSON.stringify(h.afterValue, null, 2)}
                    </pre>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {/* Revenue split Founder confirm */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent
          title="Confirm revenue split change"
          description="Effect: all future quotes and P&L projections will split using these updated percentages."
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={confirmAndSaveSplit} loading={saveMutation.isPending}>
                Confirm split change
              </Button>
            </>
          }
        >
          <p className="text-sm text-pos-ink/80">
            New split:{" "}
            <strong>
              {(draft as RevenueSplitConfig)?.supervisorPct}% Supervisor / {(draft as RevenueSplitConfig)?.doerPct}% Doer pool /{" "}
              {(draft as RevenueSplitConfig)?.platformPct}% AssignX
            </strong>
          </p>
        </DialogContent>
      </Dialog>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel="Update company revenue split"
        onVerified={() => saveMutation.mutate()}
      />
    </div>
  );
}

/* Sub-editors ------------------------------------------------------------ */

function RevenueSplitEditor({
  value,
  onChange,
  disabled,
}: {
  value: RevenueSplitConfig;
  onChange: (v: RevenueSplitConfig) => void;
  disabled: boolean;
}) {
  const sum = value.supervisorPct + value.doerPct + value.platformPct;
  return (
    <div className="space-y-4">
      <Note tone="sky">
        Override note: Decisions set the split to 33% Supervisor, 33% Doer pool, and 34% AssignX on the full quote (replacing the PRD 2.4 tiered 35/45/55% doer cut and salaried supervisors). Only the Founder can change this.
      </Note>
      <div className="grid max-w-xl grid-cols-3 gap-3">
        <Field label="Supervisor (%)">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              disabled={disabled}
              value={String(value.supervisorPct)}
              onChange={(e) => onChange({ ...value, supervisorPct: Number.parseInt(e.target.value || "0", 10) })}
            />
          )}
        </Field>
        <Field label="Doer pool (%)">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              disabled={disabled}
              value={String(value.doerPct)}
              onChange={(e) => onChange({ ...value, doerPct: Number.parseInt(e.target.value || "0", 10) })}
            />
          )}
        </Field>
        <Field label="AssignX (%)">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              disabled={disabled}
              value={String(value.platformPct)}
              onChange={(e) => onChange({ ...value, platformPct: Number.parseInt(e.target.value || "0", 10) })}
            />
          )}
        </Field>
      </div>
      <p className={sum === 100 ? "text-xs font-medium text-pos-green" : "text-xs font-medium text-danger-ink"}>
        Total: {sum}% (must equal 100%)
      </p>
    </div>
  );
}

function RateReferenceEditor({
  value,
  onChange,
}: {
  value: RateReferenceRow[];
  onChange: (v: RateReferenceRow[]) => void;
}) {
  const updateRow = (idx: number, patch: Partial<RateReferenceRow>) => {
    onChange(value.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="pos-table w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th className="px-3 py-2 text-left">Category</th>
              <th className="px-3 py-2 text-left">Scope</th>
              <th className="px-3 py-2 text-left">Currency</th>
              <th className="px-3 py-2 text-left">Low</th>
              <th className="px-3 py-2 text-left">Typical</th>
              <th className="px-3 py-2 text-left">High</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-pos-line">
            {value.map((row, idx) => (
              <tr key={row.id}>
                <td className="p-2">
                  <Input
                    value={row.category}
                    onChange={(e) => updateRow(idx, { category: e.target.value })}
                    className="h-8 text-xs"
                  />
                </td>
                <td className="p-2">
                  <Select
                    variant="sm"
                    value={row.scopeBand}
                    onChange={(v) => updateRow(idx, { scopeBand: v as ScopeBand })}
                    options={[
                      { value: "small", label: "Small" },
                      { value: "medium", label: "Medium" },
                      { value: "large", label: "Large" },
                      { value: "complex", label: "Complex" },
                    ]}
                  />
                </td>
                <td className="p-2">
                  <Select
                    variant="sm"
                    value={row.currency}
                    onChange={(v) => updateRow(idx, { currency: v as Currency })}
                    options={CURRENCIES.map((c) => ({ value: c, label: c }))}
                  />
                </td>
                <td className="p-2">
                  <Input
                    defaultValue={minorToMajorString(row.lowMinor)}
                    onBlur={(e) => {
                      const m = parseMajorToMinor(e.target.value);
                      if (m !== null) updateRow(idx, { lowMinor: m });
                    }}
                    className="h-8 w-24 text-xs tabular"
                  />
                </td>
                <td className="p-2">
                  <Input
                    defaultValue={minorToMajorString(row.typicalMinor)}
                    onBlur={(e) => {
                      const m = parseMajorToMinor(e.target.value);
                      if (m !== null) updateRow(idx, { typicalMinor: m });
                    }}
                    className="h-8 w-24 text-xs tabular"
                  />
                </td>
                <td className="p-2">
                  <Input
                    defaultValue={minorToMajorString(row.highMinor)}
                    onBlur={(e) => {
                      const m = parseMajorToMinor(e.target.value);
                      if (m !== null) updateRow(idx, { highMinor: m });
                    }}
                    className="h-8 w-24 text-xs tabular"
                  />
                </td>
                <td className="p-2 text-right">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete rate band"
                    onClick={() => onChange(value.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={() =>
          onChange([
            ...value,
            {
              id: `rr-${Date.now()}`,
              category: "something-else",
              scopeBand: "medium",
              currency: "INR",
              lowMinor: 2500_00,
              typicalMinor: 5000_00,
              highMinor: 9000_00,
            },
          ])
        }
      >
        <Plus className="h-3.5 w-3.5" /> Add rate band
      </Button>
    </div>
  );
}

function DoerLevelsEditor({
  value,
  onChange,
}: {
  value: DoerLevelRule[];
  onChange: (v: DoerLevelRule[]) => void;
}) {
  return (
    <div className="space-y-3">
      <Note tone="muted">
        PRD level percentage fields are kept read-only because active project payouts follow the 33/33/34 revenue split until the PM changes it.
      </Note>
      <div className="grid grid-cols-3 gap-4">
        {value.map((lvl, idx) => (
          <div key={lvl.level} className="rounded-[12px] border border-pos-line bg-pos-muted/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-pos-ink">Level {lvl.level}</span>
              <Pill tone="neutral" dot={false}>
                PRD {lvl.legacyPrdCutPct}%: Not used: split is 33/33/34
              </Pill>
            </div>
            <Field label="Minimum completed projects">
              {({ id }) => (
                <Input
                  id={id}
                  type="number"
                  min={0}
                  value={String(lvl.minProjects)}
                  onChange={(e) =>
                    onChange(
                      value.map((r, i) =>
                        i === idx ? { ...r, minProjects: Number.parseInt(e.target.value || "0", 10) } : r,
                      ),
                    )
                  }
                />
              )}
            </Field>
            <Field label="Minimum average rating">
              {({ id }) => (
                <Input
                  id={id}
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  placeholder="None for Level 1"
                  value={lvl.minRating === null ? "" : String(lvl.minRating)}
                  onChange={(e) =>
                    onChange(
                      value.map((r, i) =>
                        i === idx
                          ? { ...r, minRating: e.target.value === "" ? null : Number.parseFloat(e.target.value) }
                          : r,
                      ),
                    )
                  }
                />
              )}
            </Field>
          </div>
        ))}
      </div>
    </div>
  );
}

function CategoriesEditor({
  value,
  onChange,
}: {
  value: CategoryConfig[];
  onChange: (v: CategoryConfig[]) => void;
}) {
  const [selectedSlug, setSelectedSlug] = useState<string>(value[0]?.slug ?? "");
  const current = value.find((c) => c.slug === selectedSlug) ?? value[0];

  const updateCurrent = (patch: Partial<CategoryConfig>) => {
    if (!current) return;
    onChange(value.map((c) => (c.slug === current.slug ? { ...c, ...patch } : c)));
  };

  return (
    <div className="grid grid-cols-[260px_1fr] gap-5">
      <div className="space-y-2 border-r border-pos-line pr-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-pos-ink/55">Categories ({value.length})</span>
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              const slug = `custom-${value.length + 1}`;
              onChange([
                ...value,
                {
                  slug,
                  label: "New category",
                  shortLabel: "New",
                  expertLabel: "Expert",
                  covers: "Describe scope",
                  active: true,
                  questions: [{ key: "brief_notes", label: "Additional details", type: "textarea", required: true }],
                },
              ]);
              setSelectedSlug(slug);
            }}
          >
            <Plus className="h-3 w-3" /> Add
          </Button>
        </div>
        <ul className="space-y-1">
          {value.map((cat) => (
            <li key={cat.slug}>
              <button
                type="button"
                onClick={() => setSelectedSlug(cat.slug)}
                className={
                  cat.slug === current?.slug
                    ? "flex w-full items-center justify-between rounded-[10px] bg-pos-tint px-3 py-2 text-left text-[13px] font-semibold text-pos-accent"
                    : "flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-left text-[13px] text-pos-ink/75 hover:bg-pos-muted"
                }
              >
                <span className="truncate">{cat.label}</span>
                <span className="text-[11px] opacity-65">{cat.questions.length}q</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {current ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Slug">
              {({ id }) => (
                <Input
                  id={id}
                  value={current.slug}
                  onChange={(e) => {
                    const nextSlug = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "");
                    onChange(value.map((c) => (c.slug === current.slug ? { ...c, slug: nextSlug } : c)));
                    setSelectedSlug(nextSlug);
                  }}
                />
              )}
            </Field>
            <Field label="Display label">
              {({ id }) => (
                <Input id={id} value={current.label} onChange={(e) => updateCurrent({ label: e.target.value })} />
              )}
            </Field>
            <Field label="Client-facing expert label">
              {({ id }) => (
                <Input
                  id={id}
                  value={current.expertLabel}
                  onChange={(e) => updateCurrent({ expertLabel: e.target.value })}
                />
              )}
            </Field>
          </div>
          <Field label="Scope summary">
            {({ id }) => (
              <Textarea id={id} value={current.covers} onChange={(e) => updateCurrent({ covers: e.target.value })} />
            )}
          </Field>
          <Checkbox
            checked={current.active}
            onChange={(checked) => updateCurrent({ active: checked })}
            label="Category active for new submissions"
          />

          <div className="space-y-2 border-t border-pos-line pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-pos-ink/60">
                Question set ({current.questions.length})
              </span>
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  updateCurrent({
                    questions: [
                      ...current.questions,
                      { key: `q_${current.questions.length + 1}`, label: "New question", type: "text", required: false },
                    ],
                  })
                }
              >
                <Plus className="h-3 w-3" /> Add question
              </Button>
            </div>
            <div className="space-y-2">
              {current.questions.map((q, qIdx) => (
                <div key={`${q.key}-${qIdx}`} className="grid grid-cols-[150px_1fr_130px_auto_auto] items-center gap-2 rounded-[10px] bg-pos-muted/50 p-2">
                  <Code>{q.key}</Code>
                  <Input
                    value={q.label}
                    onChange={(e) =>
                      updateCurrent({
                        questions: current.questions.map((item, i) => (i === qIdx ? { ...item, label: e.target.value } : item)),
                      })
                    }
                    className="h-8 text-xs"
                  />
                  <span className="text-xs text-pos-ink/65">{q.type}</span>
                  <Checkbox
                    checked={q.required}
                    onChange={(req) =>
                      updateCurrent({
                        questions: current.questions.map((item, i) => (i === qIdx ? { ...item, required: req } : item)),
                      })
                    }
                    label="Req"
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Remove question"
                    onClick={() =>
                      updateCurrent({ questions: current.questions.filter((_, i) => i !== qIdx) })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ReferralEditor({ value, onChange }: { value: ReferralConfig; onChange: (v: ReferralConfig) => void }) {
  return (
    <div className="grid max-w-xl grid-cols-2 gap-4">
      <Field label="Client referral credit (INR)">
        {({ id }) => (
          <Input
            id={id}
            defaultValue={minorToMajorString(value.clientCreditInrPaise)}
            onBlur={(e) => {
              const m = parseMajorToMinor(e.target.value);
              if (m !== null) onChange({ ...value, clientCreditInrPaise: m });
            }}
          />
        )}
      </Field>
      <Field label="Doer referral bonus (INR)" hint="Allowed range: Rs 100 to Rs 200">
        {({ id }) => (
          <Input
            id={id}
            defaultValue={minorToMajorString(value.doerBonusInrPaise)}
            onBlur={(e) => {
              const m = parseMajorToMinor(e.target.value);
              if (m !== null) onChange({ ...value, doerBonusInrPaise: m });
            }}
          />
        )}
      </Field>
    </div>
  );
}

function UrgencyEditor({
  value,
  onChange,
}: {
  value: UrgencyTierConfig[];
  onChange: (v: UrgencyTierConfig[]) => void;
}) {
  return (
    <div className="space-y-3">
      {value.map((tier, idx) => (
        <div key={tier.tier} className="grid grid-cols-[120px_1fr_1fr] gap-3 rounded-[12px] border border-pos-line p-3">
          <div className="flex items-center font-semibold text-pos-ink">{tier.label}</div>
          <Field label="Client-facing copy">
            {({ id }) => (
              <Input
                id={id}
                value={tier.clientDescription}
                onChange={(e) =>
                  onChange(value.map((t, i) => (i === idx ? { ...t, clientDescription: e.target.value } : t)))
                }
              />
            )}
          </Field>
          <Field label="Internal coordinator guidance">
            {({ id }) => (
              <Input
                id={id}
                value={tier.guidance}
                onChange={(e) =>
                  onChange(value.map((t, i) => (i === idx ? { ...t, guidance: e.target.value } : t)))
                }
              />
            )}
          </Field>
        </div>
      ))}
    </div>
  );
}

function SlaEditor({
  value,
  onChange,
}: {
  value: SlaTargetConfig[];
  onChange: (v: SlaTargetConfig[]) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="pos-table w-full border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th className="px-3 py-2 text-left">Queue</th>
            <th className="px-3 py-2 text-left">Target (min)</th>
            <th className="px-3 py-2 text-left">Escalate after (min)</th>
            <th className="px-3 py-2 text-left">Escalates to</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-pos-line">
          {value.map((row, idx) => (
            <tr key={row.queue}>
              <td className="px-3 py-2 font-medium text-pos-ink">{row.label}</td>
              <td className="px-3 py-2">
                <Input
                  type="number"
                  min={1}
                  value={String(row.targetMinutes)}
                  onChange={(e) =>
                    onChange(
                      value.map((r, i) =>
                        i === idx ? { ...r, targetMinutes: Number.parseInt(e.target.value || "1", 10) } : r,
                      ),
                    )
                  }
                  className="h-8 w-24 text-xs tabular"
                />
              </td>
              <td className="px-3 py-2">
                <Input
                  type="number"
                  min={1}
                  value={String(row.escalateAfterMinutes)}
                  onChange={(e) =>
                    onChange(
                      value.map((r, i) =>
                        i === idx ? { ...r, escalateAfterMinutes: Number.parseInt(e.target.value || "1", 10) } : r,
                      ),
                    )
                  }
                  className="h-8 w-24 text-xs tabular"
                />
              </td>
              <td className="px-3 py-2">
                <Input
                  value={row.escalateTo}
                  onChange={(e) =>
                    onChange(value.map((r, i) => (i === idx ? { ...r, escalateTo: e.target.value } : r)))
                  }
                  className="h-8 text-xs"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TdsEditor({ value, onChange }: { value: TdsConfig; onChange: (v: TdsConfig) => void }) {
  return (
    <div className="space-y-3">
      <Note tone="sky">
        FY 2025-26 statutory threshold under Section 194J is Rs 50,000 per doer per financial year (changed from Rs 30,000).
      </Note>
      <div className="grid max-w-xl grid-cols-3 gap-3">
        <Field label="Section">
          {({ id }) => <Input id={id} value={value.section} onChange={(e) => onChange({ ...value, section: e.target.value })} />}
        </Field>
        <Field label="Rate (%)">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              min={0}
              max={30}
              value={String(value.ratePct)}
              onChange={(e) => onChange({ ...value, ratePct: Number.parseInt(e.target.value || "0", 10) })}
            />
          )}
        </Field>
        <Field label="Annual threshold (INR)">
          {({ id }) => (
            <Input
              id={id}
              defaultValue={minorToMajorString(value.thresholdInrPaise)}
              onBlur={(e) => {
                const m = parseMajorToMinor(e.target.value);
                if (m !== null) onChange({ ...value, thresholdInrPaise: m });
              }}
            />
          )}
        </Field>
      </div>
    </div>
  );
}

function ReserveEditor({ value, onChange }: { value: ReserveConfig; onChange: (v: ReserveConfig) => void }) {
  return (
    <div className="grid max-w-md grid-cols-2 gap-4">
      <Field label="Margin withheld (%)">
        {({ id }) => (
          <Input
            id={id}
            type="number"
            min={0}
            max={50}
            value={String(value.pct)}
            onChange={(e) => onChange({ ...value, pct: Number.parseInt(e.target.value || "0", 10) })}
          />
        )}
      </Field>
      <Field label="Hold duration (days)">
        {({ id }) => (
          <Input
            id={id}
            type="number"
            min={1}
            max={365}
            value={String(value.holdDays)}
            onChange={(e) => onChange({ ...value, holdDays: Number.parseInt(e.target.value || "1", 10) })}
          />
        )}
      </Field>
    </div>
  );
}
