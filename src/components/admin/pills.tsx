import { cn } from "@/lib/cn";
import { PROJECT_STATUS_META, ROLE_META, URGENCY_META, humanizeCode, type Tone } from "@/lib/config";
import type { CategorySlug, ProjectStatus, Urgency, UserRole } from "@/types/domain";

const TONE: Record<Tone, string> = {
  neutral: "bg-neutral-bg text-neutral-ink",
  info: "bg-info-bg text-info-ink",
  success: "bg-success-bg text-success-ink",
  warning: "bg-warning-bg text-warning-ink",
  danger: "bg-danger-bg text-danger-ink",
  violet: "bg-violet-bg text-violet-ink",
  primary: "bg-primary-light text-primary-ink",
};

const DOT: Record<Tone, string> = {
  neutral: "bg-neutral-dot",
  info: "bg-info-dot",
  success: "bg-success-dot",
  warning: "bg-warning-dot",
  danger: "bg-danger-dot",
  violet: "bg-violet-dot",
  primary: "bg-primary",
};

/** Status is never conveyed by colour alone: every pill carries its text label. */
export function Pill({
  tone = "neutral",
  dot = true,
  pulse = false,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium",
        TONE[tone],
        className,
      )}
    >
      {dot ? (
        <span
          className={cn("h-1.5 w-1.5 rounded-full", DOT[tone], pulse && "animate-[pulse-dot_1.6s_ease-in-out_infinite]")}
          aria-hidden="true"
        />
      ) : null}
      {children}
    </span>
  );
}

export function StatusPill({ status, className }: { status: ProjectStatus; className?: string }) {
  // A status AdminX doesn't know is shown as-is in a neutral pill, never a crash.
  const s = PROJECT_STATUS_META[status] ?? { label: humanizeCode(String(status ?? "")), tone: "neutral" as const };
  return (
    <Pill tone={s.tone} className={className}>
      {s.label}
    </Pill>
  );
}

export function UrgencyPill({ urgency, hideStandard = false }: { urgency: Urgency; hideStandard?: boolean }) {
  if (hideStandard && urgency === "standard") return null;
  const u = URGENCY_META[urgency] ?? { label: humanizeCode(String(urgency ?? "")), tone: "neutral" as const };
  return (
    <Pill tone={u.tone} dot={false}>
      {u.label}
    </Pill>
  );
}

export function RolePill({ role, className }: { role: UserRole | "SYSTEM"; className?: string }) {
  const r = (role in ROLE_META ? ROLE_META[role as UserRole] : undefined) ?? {
    label: humanizeCode(String(role ?? "")),
    tone: "neutral" as const,
  };
  // A role is a fact, not a state to act on: plain text, no pill.
  return <span className={cn("whitespace-nowrap text-[13px] font-medium text-pos-ink/80", className)}>{r.label}</span>;
}

const CATEGORY_LABELS: Record<string, { label: string; tint: string }> = {
  "writing-content": { label: "Writing & Content", tint: "bg-[#eef4ff] text-[#2f4fb5] dark:bg-[#1e2a45] dark:text-[#9fc0ff]" },
  design: { label: "Design", tint: "bg-[#fdf0f7] text-[#a3306f] dark:bg-[#3a1f32] dark:text-[#f9a8d4]" },
  "creative-media": { label: "Creative & Media", tint: "bg-[#fff3e8] text-[#a8521a] dark:bg-[#3b2517] dark:text-[#fdba74]" },
  "it-software": { label: "IT & Software", tint: "bg-[#eafaf0] text-[#147a3a] dark:bg-[#173626] dark:text-[#5fe88a]" },
  "ai-agents-automations": { label: "AI & Automations", tint: "bg-[#f2efff] text-[#5a3ec8] dark:bg-[#2a2146] dark:text-[#c4b5fd]" },
  marketing: { label: "Marketing", tint: "bg-[#fff8e1] text-[#8a6100] dark:bg-[#3a3014] dark:text-[#fcd34d]" },
  "research-business": { label: "Research & Business", tint: "bg-[#ecf4fd] text-[#1f73c4] dark:bg-[#1b2c40] dark:text-[#93c5fd]" },
  "something-else": { label: "Something Else", tint: "bg-neutral-bg text-neutral-ink" },
};

export function CategoryBadge({ category, labelOverride, className }: { category: CategorySlug; labelOverride?: string; className?: string }) {
  const c = CATEGORY_LABELS[category] ?? { label: labelOverride ?? String(category), tint: "bg-neutral-bg text-neutral-ink" };
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-[13px] font-medium", c.tint, className)}>
      {labelOverride ?? c.label}
    </span>
  );
}

export function Code({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("ident text-[13px] font-medium tracking-tight text-pos-ink/80", className)}>{children}</span>;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-pos-line bg-pos-surface px-1.5 font-mono text-[13px] font-medium text-pos-ink/60">
      {children}
    </kbd>
  );
}
