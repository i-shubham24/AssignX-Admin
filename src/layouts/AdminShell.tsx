import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  ChevronsLeft,
  ChevronsRight,
  Lock,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import { fetchOverview } from "@/api/admin";
import { AdminXMark } from "@/components/admin/primitives";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/datetime";
import { useOperator, useSession } from "@/providers/session";
import { ADMIN_NAV } from "@/routes/nav";
import { useUiStore } from "@/stores/useUiStore";
import { CommandPalette } from "@/features/shell/CommandPalette";
import { LockOverlay } from "@/features/shell/LockOverlay";

export function AdminShell() {
  const operator = useOperator();
  const { signOut, lockSession } = useSession();
  const location = useLocation();
  const navigate = useNavigate();

  const dark = useUiStore((s) => s.dark);
  const toggleDark = useUiStore((s) => s.toggleDark);
  const railExpanded = useUiStore((s) => s.railExpanded);
  const toggleRail = useUiStore((s) => s.toggleRail);
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);

  const [hoveredTip, setHoveredTip] = useState<{ label: string; top: number } | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ["admin", "overview", "shell-alerts"],
    queryFn: fetchOverview,
    staleTime: 60_000,
  });

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    setHoveredTip(null);
    setAlertsOpen(false);
    setProfileOpen(false);
    setMobileNavOpen(false);
  }, [location.pathname]);

  const railWidthClass = railExpanded ? "w-[260px] lg:w-[228px]" : "w-[260px] lg:w-[74px]";
  const mainMarginClass = railExpanded ? "lg:ml-[228px]" : "lg:ml-[74px]";

  const alertCount = (overviewQuery.data?.alerts.length ?? 0) + (overviewQuery.data?.slaBreaches.length ?? 0);
  const initials = operator.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const roleLabel = operator.role.charAt(0) + operator.role.slice(1).toLowerCase();

  return (
    <div className="pos-root min-h-screen overflow-x-clip">
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* Left Navigation Rail (SynTax layout + mobile slide-over) */}
      <aside
        aria-label="AdminX navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex max-w-[85vw] flex-col border-r border-pos-line bg-pos-surface px-3 transition-[width,transform] duration-200 ease-[var(--ease-spring)] lg:z-40",
          mobileNavOpen ? "translate-x-0 shadow-soft-lg lg:shadow-none" : "-translate-x-full lg:translate-x-0",
          railWidthClass,
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between">
          <button
            type="button"
            onClick={toggleRail}
            className="hidden cursor-pointer items-center gap-2.5 rounded-[12px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pos-accent lg:flex"
            aria-label={railExpanded ? "Collapse navigation" : "Expand navigation"}
            title={railExpanded ? "Collapse sidebar" : "Expand sidebar"}
          >
            <AdminXMark size={32} />
            {railExpanded ? (
              <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-pos-ink">AdminX</span>
            ) : null}
          </button>
          <div className="flex w-full items-center justify-between lg:hidden">
            <span className="flex items-center gap-2.5">
              <AdminXMark size={30} />
              <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-pos-ink">AdminX</span>
            </span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-pos-ink/60 hover:bg-pos-muted hover:text-pos-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <nav
          className={cn(
            "mt-2 flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden py-1 [scrollbar-width:thin]",
            !railExpanded && "lg:items-center",
          )}
          onScroll={() => setHoveredTip(null)}
        >
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.to === "/"
                ? location.pathname === "/"
                : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);

            return (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.to === "/"}
                aria-label={item.label}
                aria-current={isActive ? "page" : undefined}
                onMouseEnter={(e) => {
                  if (!railExpanded) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHoveredTip({ label: item.label, top: rect.top + rect.height / 2 });
                  }
                }}
                onMouseLeave={() => setHoveredTip(null)}
                className={cn(
                  "group relative flex h-11 shrink-0 cursor-pointer items-center gap-3 rounded-[13px] transition-colors",
                  railExpanded ? "w-full px-3" : "w-full px-3 lg:w-11 lg:justify-center lg:px-0",
                  isActive
                    ? "bg-pos-tint font-semibold text-pos-accent"
                    : "font-medium text-pos-ink/70 hover:bg-pos-muted hover:text-pos-ink",
                )}
              >
                <Icon className="h-[20px] w-[20px] shrink-0" strokeWidth={1.65} aria-hidden="true" />
                <span className={cn("truncate text-[14px]", !railExpanded && "lg:hidden")}>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className={cn("mb-3 mt-1 hidden shrink-0 border-t border-pos-line/70 pt-2 lg:block", !railExpanded && "lg:flex lg:justify-center")}>
          <button
            type="button"
            onClick={toggleRail}
            aria-label={railExpanded ? "Collapse navigation" : "Expand navigation"}
            className={cn(
              "flex h-10 cursor-pointer items-center gap-3 rounded-[12px] text-pos-ink/60 transition-colors hover:bg-pos-muted hover:text-pos-ink",
              railExpanded ? "w-full px-3" : "w-10 justify-center",
            )}
          >
            {railExpanded ? <ChevronsLeft className="h-4 w-4 shrink-0" /> : <ChevronsRight className="h-4 w-4 shrink-0" />}
            {railExpanded ? <span className="text-[13px] font-medium">Collapse</span> : null}
          </button>
        </div>
      </aside>

      {hoveredTip && !railExpanded ? (
        <div
          role="tooltip"
          aria-hidden="true"
          className="pointer-events-none fixed z-[90] hidden -translate-y-1/2 whitespace-nowrap rounded-[8px] bg-[#141416] px-3 py-1.5 text-[12px] font-medium text-white shadow-soft-md ring-1 ring-white/10 lg:block"
          style={{ left: "78px", top: `${hoveredTip.top}px` }}
        >
          {hoveredTip.label}
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className={cn("flex min-h-screen min-w-0 flex-col overflow-x-clip transition-[margin] duration-200", mainMarginClass)}>
        <header className="pos-header sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b px-3 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-pos-ink hover:bg-pos-muted lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="flex min-w-0 items-center gap-2 lg:hidden">
              <AdminXMark size={26} />
              <span className="font-display text-[16px] font-bold tracking-[-0.03em] text-pos-ink">AdminX</span>
            </span>
            <span className="hidden truncate text-[14px] font-medium text-pos-ink/70 lg:inline">
              Assign Experts Private Limited
            </span>
          </div>

          <div className="hidden max-w-[360px] flex-1 px-2 md:block">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-[10px] border border-pos-line bg-pos-surface pl-3.5 pr-2.5 text-left text-[14px] text-pos-ink/55 transition-colors hover:border-pos-ink/25 hover:text-pos-ink"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate">Search</span>
              <kbd className="rounded-md border border-pos-line px-1.5 py-0.5 text-[12px] font-medium text-pos-ink/55">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Quick navigation"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-pos-ink transition-colors hover:bg-pos-muted md:hidden"
            >
              <Search className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="hidden h-10 w-10 cursor-pointer items-center justify-center rounded-full text-pos-ink transition-colors hover:bg-pos-muted sm:flex"
            >
              {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            <Popover.Root open={alertsOpen} onOpenChange={setAlertsOpen}>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label={`Live alerts${alertCount ? `, ${alertCount} active` : ""}`}
                  className="relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-pos-ink transition-colors hover:bg-pos-muted sm:h-10 sm:w-10"
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {alertCount > 0 ? (
                    <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-pos-red px-1 text-[11px] font-semibold text-white ring-2 ring-pos-surface">
                      {alertCount}
                    </span>
                  ) : null}
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={10}
                  collisionPadding={12}
                  className="z-50 w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-[14px] border border-pos-line bg-pos-surface text-pos-ink shadow-soft-lg"
                >
                  <div className="flex items-center justify-between border-b border-pos-line px-4 py-3">
                    <p className="text-[15px] font-semibold">Alerts</p>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        navigate("/");
                      }}
                      className="min-h-9 cursor-pointer text-[13px] font-medium text-pos-accent hover:underline"
                    >
                      See all
                    </button>
                  </div>
                  <ul className="max-h-80 divide-y divide-pos-line/60 overflow-y-auto">
                    {(overviewQuery.data?.alerts ?? []).slice(0, 6).map((al) => (
                      <li key={al.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setAlertsOpen(false);
                            navigate(al.projectId ? `/ledger/${al.projectId}` : "/");
                          }}
                          className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-pos-muted"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2 text-[14px] font-medium text-pos-ink">
                              {al.severity === "critical" ? (
                                <span className="h-2 w-2 shrink-0 rounded-full bg-danger-dot" aria-hidden="true" />
                              ) : null}
                              <span className="truncate">{al.title}</span>
                            </span>
                            <span className="mt-0.5 block text-[13px] text-pos-ink/60">
                              {al.severity === "critical" ? "Critical. " : ""}
                              {formatRelative(al.since)}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>

            <Popover.Root open={profileOpen} onOpenChange={setProfileOpen}>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="ml-1 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-pos-ink text-[13px] font-semibold text-pos-surface transition-opacity hover:opacity-90"
                >
                  {initials}
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={10}
                  collisionPadding={12}
                  className="z-50 w-[min(290px,calc(100vw-24px))] overflow-hidden rounded-[14px] border border-pos-line bg-pos-surface text-pos-ink shadow-soft-lg"
                >
                  <div className="flex items-center gap-3 border-b border-pos-line p-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pos-ink text-[14px] font-semibold text-pos-surface">
                      {initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold text-pos-ink">{operator.fullName}</p>
                      <p className="truncate text-[13px] text-pos-ink/60">{operator.email}</p>
                      <p className="mt-0.5 text-[13px] text-pos-ink/60">{roleLabel}</p>
                    </div>
                  </div>
                  <div className="p-1.5 text-[14px]">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        toggleDark();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-pos-ink hover:bg-pos-muted"
                    >
                      {dark ? <Sun className="h-4 w-4 text-pos-ink/60" /> : <Moon className="h-4 w-4 text-pos-ink/60" />}
                      {dark ? "Light mode" : "Dark mode"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        lockSession();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-pos-ink hover:bg-pos-muted"
                    >
                      <Lock className="h-4 w-4 text-pos-ink/60" />
                      Lock session
                    </button>
                    <div className="my-1 h-px bg-pos-line" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        signOut();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-pos-red hover:bg-pos-red/10"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </button>
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-5 pb-16 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-[1520px] min-w-0">
            <Suspense
              fallback={
                <div className="space-y-4" aria-busy="true">
                  <div className="skeleton h-9 w-72 max-w-full" />
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="skeleton h-28 rounded-[12px]" />
                    <div className="skeleton h-28 rounded-[12px]" />
                    <div className="skeleton h-28 rounded-[12px]" />
                    <div className="skeleton h-28 rounded-[12px]" />
                  </div>
                  <div className="skeleton h-80 rounded-[14px]" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      <CommandPalette />
      <LockOverlay />
    </div>
  );
}
