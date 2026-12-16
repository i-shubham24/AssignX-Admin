import { normalizeCategorySlug, normalizeProjectStatus, PROJECT_STATUS_ORDER } from "@/lib/config";
import type {
  OverviewSnapshot,
  PersonDetail,
  ProjectLedgerDetail,
  ProjectLedgerRow,
  ProjectStatus,
} from "@/types/domain";

/**
 * Response adapters. The backend and the other surfaces spell statuses and categories
 * differently (DRAFT, UNDER_REVIEW, CONTENT_WRITING, "writing"). Every response that carries
 * them passes through here before a screen sees it. Adapters are idempotent, so demo data
 * passes through unchanged.
 */

export function adaptLedgerRow(row: ProjectLedgerRow): ProjectLedgerRow {
  return {
    ...row,
    status: normalizeProjectStatus(row.status),
    category: normalizeCategorySlug(row.category),
  };
}

export function adaptLedgerPage<P extends { items: ProjectLedgerRow[] }>(page: P): P {
  return { ...page, items: (page.items ?? []).map(adaptLedgerRow) };
}

export function adaptLedgerDetail(detail: ProjectLedgerDetail): ProjectLedgerDetail {
  return {
    ...detail,
    project: adaptLedgerRow(detail.project),
    doers: (detail.doers ?? []).map((d) => ({ ...d, discipline: normalizeCategorySlug(d.discipline) })),
  };
}

export function adaptOverview(snapshot: OverviewSnapshot): OverviewSnapshot {
  const counts = Object.fromEntries(PROJECT_STATUS_ORDER.map((s) => [s, 0])) as Record<ProjectStatus, number>;
  for (const [raw, value] of Object.entries(snapshot.projectsByStatus ?? {})) {
    const key = normalizeProjectStatus(raw);
    counts[key] = (counts[key] ?? 0) + (Number.isFinite(value) ? value : 0);
  }
  return {
    ...snapshot,
    projectsByStatus: counts,
    stalledProjects: (snapshot.stalledProjects ?? []).map(adaptLedgerRow),
  };
}

export function adaptPersonDetail(detail: PersonDetail): PersonDetail {
  return { ...detail, projects: (detail.projects ?? []).map(adaptLedgerRow) };
}
