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
import { CONFIG_KEYS, CONFIG_META, validateConfigValue } from "@/lib/config-keys";
import { env } from "@/lib/env";
import type {
  CategoryConfig,
  ConfigKey,
  DoerLevelRule,
  LevelDemotionRule,
  RateReferenceRow,
  ReserveConfig,
  RevenueSplitConfig,
  ScopeBand,
  SlaTargetConfig,
  TdsConfig,
  UploadLimitsConfig,
  UrgencyTierConfig,
} from "@/types/domain";

function parseSafeInt(raw: string, fallback = 0): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

export default function ConfigPage() {
  const operator = useOperator();
  const { needsStepUpReauth } = useSession();
  const queryClient = useQueryClient();
  const isFounder = operator.role === "FOUNDER";

  const [activeKey, setActiveKey] = useState<ConfigKey>("revenueSplit");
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
  const activeMeta = CONFIG_META[activeKey];
  const canEdit = !activeMeta.founderOnly || isFounder;
  // The backend DTO has no reason field yet (AX-006), so only the demo store can keep one.
  const reasonRequired = env.demoMode;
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
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "config"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      // AX-006 returns { key, version }; the fresh value arrives with the refetch.
      setDraftState(null);
      setReason("");
      setConfirmOpen(false);
      setConflictBanner(null);
      setSaveError(null);
      toast.success(`Saved ${CONFIG_META[activeKey].label.toLowerCase()} (version ${updated?.version ?? expectedVersion + 1}).`);
    },
    onError: (err) => {
      const status = getErrorStatus(err);
      if (status === 409) {
        setConflictBanner("Someone changed this. Reload to see their version.");
      }
      setSaveError(toUserError(err, "Could not save this setting."));
      setConfirmOpen(false);
    },
  });

  const triggerSave = () => {
    setSaveError(null);
    if (!canEdit) {
      setSaveError(`Only the founder can change ${activeMeta.label.toLowerCase()}.`);
      return;
    }
    const validationError = validateConfigValue(activeKey, activeDraft);
    if (validationError) {
      setSaveError(validationError);
      return;
    }
    if (reasonRequired && reason.trim().length < 3) {
      setSaveError("Say why you're changing this.");
      return;
    }
    if (activeKey === "revenueSplit") {
      setConfirmOpen(true);
      return;
    }
    if (activeMeta.stepUp && needsStepUpReauth()) {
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
        kicker="Business rules"
        title="Configuration"
        sub="Change business rules without a release. Every save keeps the old version and shows up in the audit log."
        actions={
          activeEntry ? (
            <Button variant="outline" onClick={() => setHistoryOpen(true)}>
              <History className="h-4 w-4" /> Version history (v{activeEntry.version})
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap gap-1.5 rounded-[14px] bg-pos-muted p-1.5" role="tablist" aria-label="Configuration sections">
        {CONFIG_KEYS.map((key) => {
          const t = { key, label: CONFIG_META[key].tab };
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
        title={activeMeta.label}
        sub={
          activeEntry
            ? [
                `Version ${activeEntry.version}`,
                activeEntry.updatedAt ? `last changed ${formatIstDateTime(activeEntry.updatedAt)}` : null,
                activeEntry.updatedBy ? `by ${activeEntry.updatedBy}` : null,
              ]
                .filter(Boolean)
                .join(", ")
            : undefined
        }
      >
        {activeEntry && activeDraft !== null ? (
          <div key={`${activeKey}-v${activeEntry.version}`} className="space-y-5">
            <p className="text-[13px] text-pos-ink/70">{activeMeta.description}</p>

            {activeKey === "revenueSplit" ? (
              <RevenueSplitEditor
                value={activeDraft as RevenueSplitConfig}
                onChange={updateDraft}
                disabled={!isFounder}
              />
            ) : null}

            {activeKey === "rateReference" ? (
              <RateReferenceEditor
                value={activeDraft as RateReferenceRow[]}
                onChange={updateDraft}
                categories={configuredCategories}
              />
            ) : null}

            {activeKey === "levels" ? (
              <DoerLevelsEditor value={activeDraft as DoerLevelRule[]} onChange={updateDraft} />
            ) : null}

            {activeKey === "levels.demotion" ? (
              <DemotionEditor value={activeDraft as LevelDemotionRule} onChange={updateDraft} />
            ) : null}

            {activeKey === "categories" ? (
              <CategoriesEditor value={activeDraft as CategoryConfig[]} onChange={updateDraft} />
            ) : null}

            {activeKey === "credits.capPct" ? (
              <WholeNumberEditor label="Most of a quote payable with credits (%)" hint="Default 30%" min={0} max={100} value={activeDraft as number} onChange={updateDraft} />
            ) : null}

            {activeKey === "credits.referralAmountInrMinor" ? (
              <RupeeEditor label="Client referral credit (INR)" value={activeDraft as number} onChange={updateDraft} />
            ) : null}

            {activeKey === "doerReferral.bonusInrMinor" ? (
              <RupeeEditor label="Doer referral bonus (INR)" hint="Between Rs 100 and Rs 200" value={activeDraft as number} onChange={updateDraft} />
            ) : null}

            {activeKey === "urgency" ? (
              <UrgencyEditor value={activeDraft as UrgencyTierConfig[]} onChange={updateDraft} />
            ) : null}

            {activeKey === "sla" ? (
              <SlaEditor value={activeDraft as SlaTargetConfig[]} onChange={updateDraft} />
            ) : null}

            {activeKey === "tds" ? (
              <TdsEditor value={activeDraft as TdsConfig} onChange={updateDraft} />
            ) : null}

            {activeKey === "reserve" ? (
              <ReserveEditor value={activeDraft as ReserveConfig} onChange={updateDraft} />
            ) : null}

            {activeKey === "doer.concurrencyCap" ? (
              <WholeNumberEditor label="Active projects per doer" hint="Default 3" min={1} max={20} value={activeDraft as number} onChange={updateDraft} />
            ) : null}

            {activeKey === "offer.expiryMinutes" ? (
              <WholeNumberEditor label="Minutes to accept an offer" hint="Default 120" min={5} max={10080} value={activeDraft as number} onChange={updateDraft} />
            ) : null}

            {activeKey === "revisions.free" ? (
              <WholeNumberEditor label="Free revision rounds" hint="Default 3" min={0} max={20} value={activeDraft as number} onChange={updateDraft} />
            ) : null}

            {activeKey === "flags.max" ? (
              <WholeNumberEditor label="Flags per project" hint="Default 3" min={1} max={20} value={activeDraft as number} onChange={updateDraft} />
            ) : null}

            {activeKey === "uploads" ? (
              <UploadsEditor value={activeDraft as UploadLimitsConfig} onChange={updateDraft} />
            ) : null}

            {activeKey === "currencies" ? (
              <CurrenciesEditor value={activeDraft as Currency[]} onChange={updateDraft} disabled={!isFounder} />
            ) : null}

            <div className="border-t border-pos-line pt-4">
              <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[1fr_auto]">
                {reasonRequired ? (
                  <Field label="Why are you changing this?" required error={saveError}>
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        placeholder="Shown in the audit log"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                      />
                    )}
                  </Field>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs text-pos-ink/60">
                      The audit log records who changed what and the old and new values.
                    </p>
                    {saveError ? (
                      <p role="alert" className="text-xs font-medium text-danger-ink">
                        {saveError}
                      </p>
                    ) : null}
                  </div>
                )}
                <Button
                  variant="primary"
                  onClick={triggerSave}
                  loading={saveMutation.isPending}
                  disabled={!canEdit}
                >
                  <Save className="h-4 w-4" /> Save as version {expectedVersion + 1}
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
          title={`Version history: ${activeMeta.label}`}
          description="Every save keeps a copy of the old version."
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
                      Version {h.version}
                      {h.updatedBy ? ` by ${h.updatedBy}` : ""}
                    </span>
                    <span className="text-pos-ink/55">{h.updatedAt ? formatIstDateTime(h.updatedAt) : ""}</span>
                  </div>
                  {h.reason ? <p className="mt-1 text-pos-ink/80">{h.reason}</p> : null}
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
        actionLabel={`change ${activeMeta.label.toLowerCase()}`}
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
        Each quote is split 33% supervisor, 33% doer pool and 34% AssignX. This replaces the PRD's per-level doer cut (35, 45 and 55%) and salaried supervisors. Only the founder can change it.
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
        The PRD's per-level doer cut is shown but can't be edited here: payouts follow the 33 / 33 / 34 split until the PM changes it.
      </Note>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {value.map((lvl, idx) => (
          <div key={lvl.level} className="space-y-3 rounded-[12px] border border-pos-line bg-pos-muted/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-pos-ink">Level {lvl.level}</span>
              <Pill tone="neutral" dot={false}>
                PRD cut {lvl.cutPct}%, not used while the split is 33 / 33 / 34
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

function WholeNumberEditor({
  label,
  hint,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="max-w-xs">
      <Field label={label} hint={hint}>
        {({ id }) => (
          <Input
            id={id}
            type="number"
            min={min}
            max={max}
            step={1}
            value={String(value)}
            onChange={(e) => onChange(parseSafeInt(e.target.value, min))}
          />
        )}
      </Field>
    </div>
  );
}

function RupeeEditor({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="max-w-xs">
      <Field label={label} hint={hint}>
        {({ id }) => (
          <Input
            id={id}
            inputMode="decimal"
            defaultValue={minorToMajorString(value)}
            onBlur={(e) => {
              const m = parseMajorToMinor(e.target.value);
              if (m !== null) onChange(m);
            }}
          />
        )}
      </Field>
    </div>
  );
}

function DemotionEditor({ value, onChange }: { value: LevelDemotionRule; onChange: (v: LevelDemotionRule) => void }) {
  return (
    <div className="grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Average rating below" hint="Default 3.5">
        {({ id }) => (
          <Input
            id={id}
            type="number"
            step="0.1"
            min={0}
            max={5}
            value={String(value.avgBelow)}
            onChange={(e) => {
              const n = Number.parseFloat(e.target.value);
              onChange({ ...value, avgBelow: Number.isFinite(n) ? n : 0 });
            }}
          />
        )}
      </Field>
      <Field label="Over the last N rated projects" hint="Default 10">
        {({ id }) => (
          <Input
            id={id}
            type="number"
            min={1}
            max={100}
            value={String(value.window)}
            onChange={(e) => onChange({ ...value, window: parseSafeInt(e.target.value, 1) })}
          />
        )}
      </Field>
    </div>
  );
}

const MB = 1024 * 1024;

function UploadsEditor({ value, onChange }: { value: UploadLimitsConfig; onChange: (v: UploadLimitsConfig) => void }) {
  return (
    <div className="space-y-4">
      <div className="grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Files per upload" hint="PRD: 8">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              min={1}
              max={50}
              value={String(value.maxFiles)}
              onChange={(e) => onChange({ ...value, maxFiles: parseSafeInt(e.target.value, 1) })}
            />
          )}
        </Field>
        <Field label="Size per file (MB)" hint="PRD: 25 MB">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              min={1}
              value={String(Math.round(value.maxFileBytes / MB))}
              onChange={(e) => onChange({ ...value, maxFileBytes: parseSafeInt(e.target.value, 1) * MB })}
            />
          )}
        </Field>
        <Field label="Total size (MB)" hint="PRD: 100 MB">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              min={1}
              value={String(Math.round(value.maxTotalBytes / MB))}
              onChange={(e) => onChange({ ...value, maxTotalBytes: parseSafeInt(e.target.value, 1) * MB })}
            />
          )}
        </Field>
      </div>
      <Field label="Allowed file types" hint="One per line, for example application/pdf">
        {({ id }) => (
          <Textarea
            id={id}
            rows={6}
            className="font-mono text-xs"
            value={value.mimeAllowlist.join("\n")}
            onChange={(e) =>
              onChange({
                ...value,
                mimeAllowlist: e.target.value
                  .split("\n")
                  .map((m) => m.trim())
                  .filter(Boolean),
              })
            }
          />
        )}
      </Field>
    </div>
  );
}

function CurrenciesEditor({
  value,
  onChange,
  disabled,
}: {
  value: Currency[];
  onChange: (v: Currency[]) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-3">
      <Note tone="sky">Quotes are INR only for now. Turn on another currency only after the PM agrees.</Note>
      <div className="flex flex-wrap gap-4">
        {CURRENCIES.map((c) => (
          <Checkbox
            key={c}
            label={c}
            checked={value.includes(c)}
            disabled={disabled || c === "INR"}
            onChange={(checked) => onChange(checked ? [...value, c] : value.filter((x) => x !== c))}
          />
        ))}
      </div>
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
        Under section 194J, TDS starts once a doer's payments in a financial year pass Rs 50,000 (raised from Rs 30,000 in FY 2025-26).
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
              defaultValue={minorToMajorString(value.annualThresholdInrMinor)}
              onBlur={(e) => {
                const m = parseMajorToMinor(e.target.value);
                if (m !== null) onChange({ ...value, annualThresholdInrMinor: m });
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
