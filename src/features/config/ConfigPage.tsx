import { useState } from "react";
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

const STEP_UP_CONFIG_KEYS = new Set<ConfigKey>([
  "revenue_split",
  "rate_reference",
  "doer_levels",
  "referral_amounts",
  "credit_cap_pct",
  "tds_settings",
  "reserve_settings",
]);

function parseSafeInt(raw: string, fallback = 0): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function validateConfigDraft(key: ConfigKey, raw: unknown): string | null {
  if (raw === null || raw === undefined) return "Configuration data is not ready yet.";
  if (key === "revenue_split") {
    const v = raw as RevenueSplitConfig;
    if ([v.supervisorPct, v.doerPct, v.platformPct].some((n) => !Number.isFinite(n) || n < 0)) {
      return "Revenue split percentages cannot be negative.";
    }
    if (v.supervisorPct + v.doerPct + v.platformPct !== 100) {
      return "Supervisor, Doer pool, and AssignX percentages must total 100%.";
    }
  } else if (key === "rate_reference") {
    const rows = raw as RateReferenceRow[];
    for (const r of rows) {
      if (!r.category.trim()) return "Every rate reference row must specify a category slug.";
      if (r.lowMinor < 0 || r.typicalMinor < r.lowMinor || r.highMinor < r.typicalMinor) {
        return `Rate bounds for ${r.category} (${r.scopeBand}) must satisfy Low <= Typical <= High.`;
      }
    }
  } else if (key === "doer_levels") {
    const levels = raw as DoerLevelRule[];
    for (const l of levels) {
      if (!Number.isFinite(l.minProjects) || l.minProjects < 0) {
        return `Level ${l.level} minimum completed projects cannot be negative.`;
      }
      if (l.minRating !== null && (!Number.isFinite(l.minRating) || l.minRating < 0 || l.minRating > 5)) {
        return `Level ${l.level} minimum rating must be between 0 and 5.`;
      }
    }
  } else if (key === "categories") {
    const cats = raw as CategoryConfig[];
    if (cats.length === 0) return "At least one category must remain configured.";
    const slugs = new Set<string>();
    for (const c of cats) {
      const slug = c.slug.trim();
      if (!slug) return "Every category requires a non-empty URL slug.";
      if (slugs.has(slug)) return `Duplicate category slug: ${slug}.`;
      slugs.add(slug);
      if (!c.label.trim() || !c.expertLabel.trim()) {
        return `Category ${slug} requires both display label and expert label.`;
      }
    }
  } else if (key === "referral_amounts") {
    const v = raw as ReferralConfig;
    if (v.clientCreditInrPaise < 0) return "Client referral credit cannot be negative.";
    if (v.doerBonusInrPaise < 100_00 || v.doerBonusInrPaise > 200_00) {
      return "Doer referral cash bonus must stay between Rs 100 and Rs 200.";
    }
  } else if (key === "credit_cap_pct") {
    const cap = raw as number;
    if (!Number.isFinite(cap) || cap < 0 || cap > 100) {
      return "Credit cap must be between 0% and 100%.";
    }
  } else if (key === "urgency_tiers") {
    const tiers = raw as UrgencyTierConfig[];
    for (const t of tiers) {
      if (!t.clientDescription.trim() || !t.guidance.trim()) {
        return `Provide both client-facing copy and internal guidance for ${t.label}.`;
      }
    }
  } else if (key === "sla_targets") {
    const rows = raw as SlaTargetConfig[];
    for (const r of rows) {
      if (!Number.isFinite(r.targetMinutes) || r.targetMinutes < 1) {
        return `SLA target for ${r.label} must be at least 1 minute.`;
      }
      if (!Number.isFinite(r.escalateAfterMinutes) || r.escalateAfterMinutes < 1) {
        return `Escalation threshold for ${r.label} must be at least 1 minute.`;
      }
      if (!r.escalateTo.trim()) {
        return `Escalation owner for ${r.label} is required.`;
      }
    }
  } else if (key === "tds_settings") {
    const v = raw as TdsConfig;
    if (!v.section.trim()) return "TDS section is required.";
    if (!Number.isFinite(v.ratePct) || v.ratePct < 0 || v.ratePct > 30) {
      return "TDS rate must be between 0% and 30%.";
    }
    if (!Number.isFinite(v.thresholdInrPaise) || v.thresholdInrPaise < 0) {
      return "TDS annual threshold cannot be negative.";
    }
  } else if (key === "reserve_settings") {
    const v = raw as ReserveConfig;
    if (!Number.isFinite(v.pct) || v.pct < 0 || v.pct > 50) {
      return "Reserve percentage must be between 0% and 50%.";
    }
    if (!Number.isFinite(v.holdDays) || v.holdDays < 1 || v.holdDays > 365) {
      return "Reserve hold duration must be between 1 and 365 days.";
    }
  }
  return null;
}

export default function ConfigPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();
  const isFounder = operator.role === "FOUNDER";

  const [activeKey, setActiveKey] = useState<ConfigKey>("revenue_split");
  const [draftState, setDraftState] = useState<{ key: ConfigKey; version: number; value: unknown } | null>(null);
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
  const categoriesEntry = configsQuery.data?.find((c) => c.key === "categories");
  const configuredCategories = (categoriesEntry?.value as CategoryConfig[] | undefined) ?? [];

  const activeDraft =
    activeEntry && draftState && draftState.key === activeKey && draftState.version === activeEntry.version
      ? draftState.value
      : activeEntry?.value ?? null;

  const updateDraft = (next: unknown) => {
    if (!activeEntry) return;
    setDraftState({ key: activeKey, version: activeEntry.version, value: next });
  };

  const selectTab = (nextKey: ConfigKey) => {
    setActiveKey(nextKey);
    setDraftState(null);
    setConflictBanner(null);
    setSaveError(null);
    setConfirmOpen(false);
  };

  const expectedVersion = activeEntry?.version ?? 1;

  const saveMutation = useMutation({
    mutationFn: () =>
      updateConfigKey(
        activeKey,
        {
          value: activeDraft as never,
          expectedVersion,
          reason,
        },
        operator.id,
      ),
    onSuccess: (updated: ConfigEntry) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "config"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      setDraftState({ key: updated.key, version: updated.version, value: structuredClone(updated.value) });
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
    const validationError = validateConfigDraft(activeKey, activeDraft);
    if (validationError) {
      setSaveError(validationError);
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
    if (STEP_UP_CONFIG_KEYS.has(activeKey) && needsStepUpReauth()) {
      setReauthOpen(true);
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
              onClick={() => selectTab(t.key)}
              className={
                active
                  ? "cursor-pointer rounded-full bg-pos-ink px-3.5 py-1.5 text-[12.5px] font-medium text-pos-surface transition-colors"
                  : "cursor-pointer rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-pos-ink/65 transition-colors hover:bg-pos-surface/60 hover:text-pos-ink"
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
              setDraftState(null);
              setConflictBanner(null);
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
        {activeEntry && activeDraft !== null ? (
          <div key={`${activeKey}-v${activeEntry.version}`} className="space-y-5">
            <p className="text-[13px] text-pos-ink/70">{activeEntry.description}</p>

            {/* 1. Revenue split */}
            {activeKey === "revenue_split" ? (
              <RevenueSplitEditor
                value={activeDraft as RevenueSplitConfig}
                onChange={updateDraft}
                disabled={!isFounder}
              />
            ) : null}

            {/* 2. Rate reference */}
            {activeKey === "rate_reference" ? (
              <RateReferenceEditor
                value={activeDraft as RateReferenceRow[]}
                onChange={updateDraft}
                categories={configuredCategories}
              />
            ) : null}

            {/* 3. Doer levels */}
            {activeKey === "doer_levels" ? (
              <DoerLevelsEditor value={activeDraft as DoerLevelRule[]} onChange={updateDraft} />
            ) : null}

            {/* 4. Categories */}
            {activeKey === "categories" ? (
              <CategoriesEditor value={activeDraft as CategoryConfig[]} onChange={updateDraft} />
            ) : null}

            {/* 5. Referral amounts */}
            {activeKey === "referral_amounts" ? (
              <ReferralEditor value={activeDraft as ReferralConfig} onChange={updateDraft} />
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
                      value={String(activeDraft as number)}
                      onChange={(e) => updateDraft(parseSafeInt(e.target.value, 0))}
                    />
                  )}
                </Field>
              </div>
            ) : null}

            {/* 7. Urgency tiers */}
            {activeKey === "urgency_tiers" ? (
              <UrgencyEditor value={activeDraft as UrgencyTierConfig[]} onChange={updateDraft} />
            ) : null}

            {/* 8. SLA targets */}
            {activeKey === "sla_targets" ? (
              <SlaEditor value={activeDraft as SlaTargetConfig[]} onChange={updateDraft} />
            ) : null}

            {/* 9. TDS settings */}
            {activeKey === "tds_settings" ? (
              <TdsEditor value={activeDraft as TdsConfig} onChange={updateDraft} />
            ) : null}

            {/* 10. Reserve settings */}
            {activeKey === "reserve_settings" ? (
              <ReserveEditor value={activeDraft as ReserveConfig} onChange={updateDraft} />
            ) : null}

            <div className="border-t border-pos-line pt-4">
              <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[1fr_auto]">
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
                  <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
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
              {(activeDraft as RevenueSplitConfig)?.supervisorPct}% Supervisor / {(activeDraft as RevenueSplitConfig)?.doerPct}% Doer pool /{" "}
              {(activeDraft as RevenueSplitConfig)?.platformPct}% AssignX
            </strong>
          </p>
        </DialogContent>
      </Dialog>

      <ReauthDialog
        open={reauthOpen}
        onOpenChange={setReauthOpen}
        actionLabel={`Update ${activeEntry?.label ?? "configuration"}`}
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
      <div className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Supervisor (%)">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              disabled={disabled}
              value={String(value.supervisorPct)}
              onChange={(e) => onChange({ ...value, supervisorPct: parseSafeInt(e.target.value, 0) })}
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
              onChange={(e) => onChange({ ...value, doerPct: parseSafeInt(e.target.value, 0) })}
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
              onChange={(e) => onChange({ ...value, platformPct: parseSafeInt(e.target.value, 0) })}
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
  categories,
}: {
  value: RateReferenceRow[];
  onChange: (v: RateReferenceRow[]) => void;
  categories: CategoryConfig[];
}) {
  const updateRow = (idx: number, patch: Partial<RateReferenceRow>) => {
    onChange(value.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const categoryOptions = categories.map((c) => ({ value: c.slug, label: c.label }));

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
                <td className="min-w-[160px] p-2">
                  {categoryOptions.some((c) => c.value === row.category) ? (
                    <Select
                      variant="sm"
                      aria-label="Category"
                      value={row.category}
                      onChange={(v) => updateRow(idx, { category: v })}
                      options={categoryOptions}
                    />
                  ) : (
                    <Input
                      value={row.category}
                      onChange={(e) => updateRow(idx, { category: e.target.value })}
                      className="h-8 text-xs"
                    />
                  )}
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {value.map((lvl, idx) => (
          <div key={lvl.level} className="space-y-3 rounded-[12px] border border-pos-line bg-pos-muted/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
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
                        i === idx ? { ...r, minProjects: parseSafeInt(e.target.value, 0) } : r,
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
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value);
                    onChange(
                      value.map((r, i) =>
                        i === idx
                          ? { ...r, minRating: e.target.value === "" || !Number.isFinite(parsed) ? null : parsed }
                          : r,
                      ),
                    );
                  }}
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
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
      <div className="space-y-2 border-b border-pos-line pb-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-4">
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
                    ? "flex w-full cursor-pointer items-center justify-between rounded-[10px] bg-pos-tint px-3 py-2 text-left text-[13px] font-semibold text-pos-accent transition-colors"
                    : "flex w-full cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-left text-[13px] text-pos-ink/75 transition-colors hover:bg-pos-muted"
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
        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                <div key={`${q.key}-${qIdx}`} className="space-y-2 rounded-[10px] bg-pos-muted/50 p-2.5">
                  <div className="grid grid-cols-1 items-center gap-2 md:grid-cols-[140px_1fr_130px_auto_auto]">
                    <Code className="truncate">{q.key}</Code>
                    <Input
                      aria-label="Question label"
                      value={q.label}
                      onChange={(e) =>
                        updateCurrent({
                          questions: current.questions.map((item, i) => (i === qIdx ? { ...item, label: e.target.value } : item)),
                        })
                      }
                      className="h-8 text-xs"
                    />
                    <Select
                      variant="sm"
                      aria-label="Question input type"
                      value={q.type}
                      onChange={(nextType) =>
                        updateCurrent({
                          questions: current.questions.map((item, i) =>
                            i === qIdx
                              ? {
                                  ...item,
                                  type: nextType,
                                  options:
                                    nextType === "select" || nextType === "multi_select"
                                      ? item.options?.length
                                        ? item.options
                                        : ["Option A", "Option B"]
                                      : undefined,
                                }
                              : item,
                          ),
                        })
                      }
                      options={[
                        { value: "text", label: "Text" },
                        { value: "textarea", label: "Long text" },
                        { value: "select", label: "Dropdown" },
                        { value: "multi_select", label: "Multi select" },
                        { value: "number", label: "Number" },
                        { value: "url", label: "URL link" },
                        { value: "yes_no", label: "Yes / No" },
                        { value: "yes_no_upload", label: "Yes / No + file" },
                        { value: "upload", label: "File upload" },
                      ]}
                    />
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
                  {q.type === "select" || q.type === "multi_select" ? (
                    <Input
                      aria-label="Dropdown options (comma separated)"
                      placeholder="Comma-separated options, e.g. Essay, Report, Case Study"
                      value={(q.options ?? []).join(", ")}
                      onChange={(e) =>
                        updateCurrent({
                          questions: current.questions.map((item, i) =>
                            i === qIdx
                              ? {
                                  ...item,
                                  options: e.target.value
                                    .split(",")
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                }
                              : item,
                          ),
                        })
                      }
                      className="h-8 text-xs"
                    />
                  ) : null}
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
    <div className="grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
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
        <div key={tier.tier} className="grid grid-cols-1 gap-3 rounded-[12px] border border-pos-line p-3 md:grid-cols-[120px_1fr_1fr]">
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
                        i === idx ? { ...r, targetMinutes: parseSafeInt(e.target.value, 1) } : r,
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
                        i === idx ? { ...r, escalateAfterMinutes: parseSafeInt(e.target.value, 1) } : r,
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
      <div className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-3">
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
              onChange={(e) => onChange({ ...value, ratePct: parseSafeInt(e.target.value, 0) })}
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
    <div className="grid max-w-md grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Margin withheld (%)">
        {({ id }) => (
          <Input
            id={id}
            type="number"
            min={0}
            max={50}
            value={String(value.pct)}
            onChange={(e) => onChange({ ...value, pct: parseSafeInt(e.target.value, 0) })}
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
            onChange={(e) => onChange({ ...value, holdDays: parseSafeInt(e.target.value, 1) })}
          />
        )}
      </Field>
    </div>
  );
}
