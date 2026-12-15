import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  ChevronsLeft,
  ChevronsRight,
  Lock,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { fetchOverview } from "@/api/admin";
import { DesktopViewportBanner } from "@/components/admin/kit";
import { AdminXMark } from "@/components/admin/primitives";
import { RolePill } from "@/components/admin/pills";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/datetime";
import { env } from "@/lib/env";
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

  const railWidthClass = railExpanded ? "w-[228px]" : "w-[228px] md:w-[74px]";
  const mainMarginClass = railExpanded ? "md:ml-[228px]" : "md:ml-[74px]";

  const alertCount = (overviewQuery.data?.alerts.length ?? 0) + (overviewQuery.data?.slaBreaches.length ?? 0);
  const initials = operator.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <div className="pos-root min-h-screen overflow-x-clip">
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] md:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* Left Navigation Rail (SynTax layout + mobile slide-over) */}
      <aside
        aria-label="AdminX navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-pos-line bg-pos-surface px-3 transition-[width,transform] duration-200 ease-[var(--ease-spring)]",
          mobileNavOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
          railWidthClass,
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between">
          <button
            type="button"
            onClick={toggleRail}
            className="hidden cursor-pointer items-center gap-2.5 rounded-[12px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pos-accent md:flex"
            aria-label={railExpanded ? "Collapse navigation" : "Expand navigation"}
            title={railExpanded ? "Collapse sidebar" : "Expand sidebar"}
          >
            <AdminXMark size={32} />
            {railExpanded ? (
              <span className="flex flex-col leading-tight">
                <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-pos-ink">AdminX</span>
                <span className="text-[11px] font-medium text-pos-ink/50">Founder console</span>
              </span>
            ) : null}
          </button>
          <div className="flex w-full items-center justify-between md:hidden">
            <span className="flex items-center gap-2.5">
              <AdminXMark size={30} />
              <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-pos-ink">AdminX</span>
            </span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="cursor-pointer rounded-full p-1.5 text-pos-ink/60 hover:bg-pos-muted hover:text-pos-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav
          className={cn(
            "mt-2 flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden py-1 [scrollbar-width:thin]",
            !railExpanded && "md:items-center",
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
                  railExpanded ? "w-full px-3" : "w-full px-3 md:w-11 md:justify-center md:px-0",
                  isActive
                    ? "bg-pos-tint font-semibold text-pos-accent"
                    : "font-medium text-pos-ink/70 hover:bg-pos-tint/65 hover:text-pos-accent",
                )}
              >
                <Icon className="h-[20px] w-[20px] shrink-0" strokeWidth={1.65} aria-hidden="true" />
                <span className={cn("truncate text-[13.5px]", !railExpanded && "md:hidden")}>{item.label}</span>
                {isActive ? (
                  <span className="absolute -left-[12px] h-7 w-[4px] rounded-r-full bg-pos-accent" aria-hidden="true" />
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className={cn("mb-3 mt-1 hidden shrink-0 border-t border-pos-line/70 pt-2 md:block", !railExpanded && "md:flex md:justify-center")}>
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
            {railExpanded ? <span className="text-[12.5px] font-medium">Collapse</span> : null}
          </button>
        </div>
      </aside>

      {hoveredTip && !railExpanded ? (
        <div
          role="tooltip"
          aria-hidden="true"
          className="pointer-events-none fixed z-[90] hidden -translate-y-1/2 whitespace-nowrap rounded-[8px] bg-[#141416] px-3 py-1.5 text-[12px] font-medium text-white shadow-soft-md ring-1 ring-white/10 md:block"
          style={{ left: "78px", top: `${hoveredTip.top}px` }}
        >
          {hoveredTip.label}
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className={cn("flex min-h-screen min-w-0 flex-col overflow-x-clip transition-[margin] duration-200", mainMarginClass)}>
        <DesktopViewportBanner />

        <header className="pos-header sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b px-4 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-pos-line bg-pos-surface text-pos-ink hover:bg-pos-tint md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="truncate text-[13.5px] font-semibold tracking-[-0.015em] text-pos-ink sm:text-[14px]">
              Assign Experts Private Limited
            </span>
            <div className="hidden h-8 shrink-0 items-center gap-2 rounded-full border border-pos-accent/35 bg-pos-surface/80 px-3 text-[12.5px] sm:inline-flex">
              <RolePill role={operator.role} />
              <span className="hidden text-pos-ink/65 lg:inline">
                {env.demoMode ? "Demo store" : env.appEnv === "production" ? "Live" : env.appEnv}
              </span>
            </div>
          </div>

          <div className="hidden max-w-[360px] flex-1 px-2 md:block">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-full border border-pos-line bg-pos-surface pl-3.5 pr-2.5 text-left text-[13px] text-pos-ink/60 transition-colors hover:border-pos-accent/60 hover:text-pos-ink"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate">Search or type a command</span>
              <kbd className="rounded-full border border-pos-line px-2 py-0.5 text-[11px] font-medium text-pos-ink/60">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Quick navigation"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-pos-line bg-pos-surface/75 text-pos-ink transition-colors hover:bg-pos-tint md:hidden"
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-pos-line bg-pos-surface/75 text-pos-ink transition-colors hover:bg-pos-tint sm:h-10 sm:w-10"
            >
              {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            <Popover.Root open={alertsOpen} onOpenChange={setAlertsOpen}>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label={`Live alerts${alertCount ? `, ${alertCount} active` : ""}`}
                  className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-pos-line bg-pos-surface/75 text-pos-ink transition-colors hover:bg-pos-tint sm:h-10 sm:w-10"
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {alertCount > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-pos-red px-1 text-[11px] font-semibold text-white ring-2 ring-pos-surface">
                      {alertCount}
                    </span>
                  ) : null}
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={10}
                  className="z-50 w-[min(390px,calc(100vw-24px))] overflow-hidden rounded-[18px] border border-pos-line bg-pos-surface text-pos-ink shadow-soft-lg"
                >
                  <div className="flex items-center justify-between border-b border-pos-line px-4 py-3">
                    <p className="text-[14.5px] font-semibold">Operational alerts</p>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        navigate("/");
                      }}
                      className="cursor-pointer text-[12.5px] font-medium text-pos-accent hover:underline"
                    >
                      View overview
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
                          <span
                            className={cn(
                              "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                              al.severity === "critical"
                                ? "bg-danger-bg text-danger-ink"
                                : al.severity === "high"
                                  ? "bg-warning-bg text-warning-ink"
                                  : "bg-info-bg text-info-ink",
                            )}
                          >
                            {al.severity === "critical" ? (
                              <ShieldAlert className="h-4 w-4" />
                            ) : (
                              <AlertTriangle className="h-4 w-4" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-pos-ink">{al.title}</span>
                            <span className="mt-0.5 block text-[12px] text-pos-ink/60">{al.detail}</span>
                            <span className="mt-1 block text-[11px] text-pos-ink/45">Since {formatRelative(al.since)}</span>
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
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#141416] text-[13px] font-semibold text-white ring-2 ring-mint/75 ring-offset-2 ring-offset-transparent transition-transform hover:scale-[1.04] sm:h-10 sm:w-10"
                >
                  {initials}
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={10}
                  className="z-50 w-[290px] overflow-hidden rounded-[18px] border border-pos-line bg-pos-surface text-pos-ink shadow-soft-lg"
                >
                  <div className="flex items-center gap-3 border-b border-pos-line p-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#141416] text-[14px] font-semibold text-white">
                      {initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[14.5px] font-semibold text-pos-ink">{operator.fullName}</p>
                      <p className="truncate text-[12px] text-pos-ink/60">{operator.email}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <RolePill role={operator.role} />
                        <span className="inline-flex items-center gap-1 rounded-full bg-pos-green/15 px-2 py-0.5 text-[11.5px] font-medium text-pos-green">
                          <ShieldCheck className="h-3 w-3" /> 2FA active
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="p-1.5 text-[13.5px]">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        toggleDark();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-pos-ink hover:bg-pos-muted"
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
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-pos-ink hover:bg-pos-muted"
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
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-pos-red hover:bg-pos-red/10"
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

        <main className="w-full min-w-0 flex-1 px-4 py-5 pb-20 sm:px-6 sm:py-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1520px] min-w-0">
            <Suspense
              fallback={
                <div className="space-y-4" aria-busy="true">
                  <div className="skeleton h-9 w-72 max-w-full" />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="skeleton h-36 rounded-[14px]" />
                    <div className="skeleton h-36 rounded-[14px]" />
                    <div className="skeleton h-36 rounded-[14px]" />
                    <div className="skeleton h-36 rounded-[14px]" />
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
