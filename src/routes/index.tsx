import { Navigate, Route, Routes } from "react-router-dom";
import { AdminShell } from "@/layouts/AdminShell";
import { lazyWithRetry as lazy } from "@/lib/lazy-with-retry";
import { RequireAdminAuth } from "./guards";

const SignInPage = lazy(() => import("@/features/auth/SignInPage"));
const OverviewPage = lazy(() => import("@/features/overview/OverviewPage"));
const PnlPage = lazy(() => import("@/features/pnl/PnlPage"));
const LedgerPage = lazy(() => import("@/features/ledger/LedgerPage"));
const ProjectDetailPage = lazy(() => import("@/features/ledger/ProjectDetailPage"));
const PeoplePage = lazy(() => import("@/features/people/PeoplePage"));
const PersonDetailPage = lazy(() => import("@/features/people/PersonDetailPage"));
const RolesPage = lazy(() => import("@/features/roles/RolesPage"));
const BansPage = lazy(() => import("@/features/bans/BansPage"));
const ConfigPage = lazy(() => import("@/features/config/ConfigPage"));
const AnalyticsPage = lazy(() => import("@/features/analytics/AnalyticsPage"));
const AuditLogPage = lazy(() => import("@/features/audit/AuditLogPage"));
const ExportsPage = lazy(() => import("@/features/exports/ExportsPage"));

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignInPage />} />
      <Route element={<RequireAdminAuth />}>
        <Route element={<AdminShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="/pnl" element={<PnlPage />} />
          <Route path="/ledger" element={<LedgerPage />} />
          <Route path="/ledger/:projectId" element={<ProjectDetailPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/:userId" element={<PersonDetailPage />} />
          <Route path="/roles" element={<RolesPage />} />
          <Route path="/bans" element={<BansPage />} />
          <Route path="/config" element={<ConfigPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/audit" element={<AuditLogPage />} />
          <Route path="/exports" element={<ExportsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
