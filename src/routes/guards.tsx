import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useSession } from "@/providers/session";

export function RequireAdminAuth() {
  const { operator, loading } = useSession();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-8" aria-busy="true">
        <div className="pos-card w-full max-w-md space-y-4 p-6">
          <div className="skeleton h-6 w-40" />
          <div className="skeleton h-4 w-64" />
          <div className="skeleton h-28 w-full rounded-xl" />
        </div>
      </div>
    );
  }
  if (!operator) {
    return <Navigate to="/sign-in" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}
