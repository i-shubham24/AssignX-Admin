import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowLeft, ArrowUpRight, Clock, Monitor, PlugZap, RotateCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatMoney, type Currency } from "@/lib/money";
import { readDeadline, readSla, type SlaReading } from "@/lib/sla";
import { useNow } from "@/lib/use-now";
import { Button } from "@/components/ui/button";
import { isNotConnected, toUserError } from "@/lib/user-error";
import { StepMark, TilePixels, type TileTone } from "./primitives";

const EASE = [0.16, 1, 0.3, 1] as const;

export function PageHeader({
  title,
  sub,
  kicker,
  actions,
  back,
  className,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  kicker?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { to: string; label: string };
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.header
      className={cn("mb-5 flex flex-wrap items-end justify-between gap-4", className)}
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: EASE }}
    >
      <div className="min-w-0">
        {back ? (
          <Link
            to={back.to}
            className="group mb-1.5 inline-flex items-center gap-1 text-xs font-semibold text-pos-ink/60 transition-colors hover:text-pos-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
            {back.label}
          </Link>
        ) : null}
        {kicker ? (
          <p className="mb-1 flex items-center gap-2 text-[13px] text-pos-ink/55">
            <StepMark tone="sky" />
            {kicker}
          </p>
        ) : null}
        <h1 className="flex flex-wrap items-center gap-3 text-[26px] font-semibold leading-tight tracking-[-0.03em] text-pos-ink sm:text-[30px]">
          {title}
        </h1>
        {sub ? <p className="mt-1 max-w-3xl text-[13.5px] text-pos-ink/60">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </motion.header>
  );
}

export function Panel({
  title,
  sub,
  actions,
  children,
  className,
  bodyClassName,
  flush = false,
}: {
  title?: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
}) {
  return (
    <section className={cn("pos-card min-w-0 overflow-hidden", className)}>
      {title || actions ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-pos-line/70 px-5 py-3.5">
          <div className="min-w-0">
            {title ? <h2 className="text-[15px] font-semibold text-pos-ink">{title}</h2> : null}
            {sub ? <p className="mt-0.5 text-[12.5px] text-pos-ink/55">{sub}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn(!flush && "p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

const STAT_TONE: Record<TileTone, string> = {
  ink: "bg-pos-ink text-pos-surface",
  sky: "bg-sky text-white dark:text-[#141416]",
  mint: "bg-mint text-[#141416]",
  muted: "bg-pos-muted text-pos-ink",
  plain: "bg-pos-surface text-pos-ink ring-1 ring-inset ring-pos-line",
};

const STAT_FOOT: Record<TileTone, string> = {
  ink: "text-pos-surface/70",
  sky: "text-white/85 dark:text-[#141416]/75",
  mint: "text-[#141416]/75",
  muted: "text-pos-ink/60",
  plain: "text-pos-ink/55",
};

export function StatTile({
  label,
  value,
  foot,
  to,
  onClick,
  tone = "plain",
  loading,
  className,
}: {
  label: string;
  value: React.ReactNode;
  foot?: React.ReactNode;
  to?: string;
  onClick?: () => void;
  tone?: TileTone;
  loading?: boolean;
  className?: string;
}) {
  const body = (
    <>
      <TilePixels tone={tone} seed={label} />
      <span className="relative text-[13px] font-medium">{label}</span>
      <span className="relative mt-auto pt-4 text-[clamp(24px,2.2vw,34px)] font-semibold leading-none tracking-[-0.035em] tabular">
        {loading ? <span className="skeleton inline-block h-8 w-20 align-middle" aria-hidden="true" /> : value}
      </span>
      {foot ? (
        <span className={cn("relative mt-2 flex items-center gap-1 text-[12px]", STAT_FOOT[tone])}>
          {foot}
          {(to || onClick) ? <ArrowUpRight className="h-3 w-3" aria-hidden="true" /> : null}
        </span>
      ) : null}
    </>
  );

  const cls = cn(
    "pixel-host relative flex min-h-[156px] min-w-0 flex-col overflow-hidden rounded-[14px] p-4 text-left transition-transform duration-150",
    (to || onClick) && "hover:-translate-y-0.5 cursor-pointer",
    STAT_TONE[tone],
    className,
  );

  if (to) {
    return (
      <Link to={to} className={cls}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon ? (
        <span
          className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-pos-tint text-pos-accent [&>svg]:h-5 [&>svg]:w-5"
          aria-hidden="true"
        >
          {icon}
        </span>
      ) : null}
      <p className="text-[15px] font-semibold text-pos-ink">{title}</p>
      {body ? <div className="mt-1 max-w-sm text-[13px] leading-relaxed text-pos-ink/60">{body}</div> : null}
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  if (isNotConnected(error)) {
    return (
      <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-pos-muted text-pos-ink/60" aria-hidden="true">
          <PlugZap className="h-5 w-5" />
        </span>
        <p className="text-[15px] font-semibold text-pos-ink">Not connected yet</p>
        <p className="mt-1 max-w-sm text-[13px] text-pos-ink/60">
          This backend endpoint is not available yet. Once deployed, data will appear here automatically.
        </p>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-danger-bg text-danger-ink" aria-hidden="true">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <p className="text-[15px] font-semibold text-pos-ink">Could not load this view</p>
      <p className="mt-1 max-w-sm text-[13px] text-pos-ink/60">{toUserError(error, "Something went wrong.")}</p>
      {onRetry ? (
        <Button className="mt-4" size="sm" variant="primary" onClick={onRetry}>
          <RotateCw /> Try again
        </Button>
      ) : null}
    </div>
  );
}

export function SkeletonRows({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("divide-y divide-pos-line/60", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-3.5">
          <span className="skeleton h-4 w-24" />
          <span className="skeleton h-4 flex-1" style={{ maxWidth: `${65 - (i % 3) * 12}%` }} />
          <span className="skeleton h-5 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function Money({
  amount,
  currency = "INR",
  className,
  precise,
}: {
  amount: number | null | undefined;
  currency?: Currency;
  className?: string;
  precise?: boolean;
}) {
  if (amount === null || amount === undefined) return <span className={cn("text-pos-ink/50", className)}>Not set</span>;
  return <span className={cn("tabular font-semibold", className)}>{formatMoney(amount, currency, { precise })}</span>;
}

const SLA_STYLE: Record<SlaReading["state"], string> = {
  ok: "bg-neutral-bg text-neutral-ink",
  due_soon: "bg-warning-bg text-warning-ink",
  breached: "bg-danger-bg text-danger-ink",
  escalated: "bg-danger-ink text-white",
};

export function SlaClock({
  since,
  target,
  escalate,
  deadline,
  warnWithin,
  className,
}: {
  since?: string | null;
  target?: number;
  escalate?: number;
  deadline?: string | null;
  warnWithin?: number;
  className?: string;
}) {
  const now = useNow();
  const reading =
    deadline !== undefined ? readDeadline(deadline, warnWithin ?? 0, now) : readSla(since, target ?? 0, escalate ?? Infinity, now);
  if (!reading) return <span className="text-xs text-pos-ink/50">No deadline</span>;
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11.5px] font-semibold tabular",
        SLA_STYLE[reading.state],
        className,
      )}
    >
      <Clock className="h-3 w-3" aria-hidden="true" />
      {reading.label}
    </span>
  );
}

export function KeyValue({
  items,
  className,
  cols = 2,
}: {
  items: { k: React.ReactNode; v: React.ReactNode }[];
  className?: string;
  cols?: 1 | 2 | 3 | 4;
}) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-3",
        cols === 1
          ? "grid-cols-1"
          : cols === 2
            ? "grid-cols-1 sm:grid-cols-2"
            : cols === 3
              ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
        className,
      )}
    >
      {items.map((item, i) => (
        <div key={i} className="min-w-0">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pos-ink/55">{item.k}</dt>
          <dd className="mt-0.5 text-[13.5px] text-pos-ink">{item.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  tone = "ink",
  className,
  "aria-label": ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; count?: number }[];
  tone?: "ink" | "sky";
  className?: string;
  "aria-label": string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-pos-muted p-1 [scrollbar-width:none]",
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12.5px] font-medium transition-colors",
              active
                ? tone === "sky"
                  ? "bg-sky text-white dark:text-[#141416]"
                  : "bg-pos-ink text-pos-surface"
                : "text-pos-ink/60 hover:bg-pos-surface/65 hover:text-pos-ink",
            )}
          >
            <span>{o.label}</span>
            {o.count !== undefined ? (
              <span
                className={cn(
                  "rounded-full px-1.5 text-[11px] tabular",
                  active ? "bg-white/20 text-current" : "bg-pos-surface text-pos-ink/70",
                )}
              >
                {o.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials =
    name
      .replace(/^R-/, "")
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "AX";
  return (
    <span
      className={cn(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#141416] text-[12px] font-semibold text-white",
        className,
      )}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function Note({
  tone = "muted",
  children,
  className,
}: {
  tone?: "ink" | "sky" | "mint" | "muted" | "warning";
  children: React.ReactNode;
  className?: string;
}) {
  const cls =
    tone === "ink"
      ? "bg-pos-ink text-pos-surface"
      : tone === "sky"
        ? "bg-sky/12 text-pos-ink ring-1 ring-sky/25"
        : tone === "mint"
          ? "bg-mint/20 text-pos-ink ring-1 ring-mint/35"
          : tone === "warning"
            ? "bg-warning-bg text-warning-ink"
            : "bg-pos-muted text-pos-ink/75";
  return <p className={cn("rounded-[10px] px-3.5 py-2.5 text-[12.5px] leading-relaxed", cls, className)}>{children}</p>;
}

export function ProgressBar({
  value,
  className,
  tone = "primary",
}: {
  value: number | null;
  className?: string;
  tone?: "primary" | "success" | "warning";
}) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-pos-muted", className)}
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500 ease-[var(--ease-spring)]",
          tone === "success" ? "bg-pos-green" : tone === "warning" ? "bg-warning-dot" : "bg-pos-accent",
        )}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

export function DesktopViewportBanner() {
  return (
    <div className="flex items-center gap-3 border-b border-warning-dot/30 bg-warning-bg px-4 py-2 text-xs font-medium text-warning-ink min-[1280px]:hidden">
      <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>AdminX is built for screens at least 1280 pixels wide. Some tables may be cramped here.</span>
    </div>
  );
}
