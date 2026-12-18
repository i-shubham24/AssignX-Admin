import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

export interface SelectOption<T extends string> {
  value: T;
  label: React.ReactNode;
  hint?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder = "Select",
  id,
  className,
  variant = "form",
  disabled,
  "aria-describedby": describedBy,
  "aria-label": ariaLabel,
}: {
  value: T | null;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  placeholder?: string;
  id?: string;
  className?: string;
  variant?: "pill" | "form" | "sm";
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild disabled={disabled}>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-describedby={describedBy}
          aria-label={ariaLabel}
          className={cn(
            "flex cursor-pointer items-center justify-between gap-2 border border-pos-line bg-pos-surface text-left text-[14px] font-medium text-pos-ink transition-colors hover:border-pos-ink/25 focus-visible:border-pos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pos-accent/25 disabled:cursor-not-allowed disabled:opacity-55",
            variant === "pill"
              ? "h-10 rounded-full px-3.5 sm:h-9"
              : variant === "sm"
                ? "h-8 rounded-[9px] px-2.5 text-[13px]"
                : "h-11 w-full rounded-[10px] px-3 sm:h-9",
            className,
          )}
        >
          <span className={cn("truncate", !current && "text-pos-ink/50")}>{current ? current.label : placeholder}</span>
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-pos-ink/55 transition-transform", open && "rotate-180")} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-[70] max-h-80 min-w-[max(200px,var(--radix-popover-trigger-width))] overflow-y-auto rounded-[12px] border border-pos-line bg-pos-surface p-1 text-pos-ink shadow-soft-lg"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const el = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLButtonElement>("[aria-selected='true'], button:not([disabled])");
            el?.focus();
          }}
        >
          <div role="listbox" aria-label={ariaLabel}>
            {options.map((o) => {
              const selected = o.value === value;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={o.disabled}
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      const items = Array.from(e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
                      const i = items.indexOf(e.currentTarget);
                      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
                    }
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-2.5 text-left text-[14px] sm:py-2 outline-none transition-colors hover:bg-pos-muted focus-visible:bg-pos-muted disabled:cursor-not-allowed disabled:opacity-50",
                    selected && "bg-pos-tint font-semibold text-pos-accent",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{o.label}</span>
                    {o.hint ? <span className="block truncate text-[13px] font-normal text-pos-ink/55">{o.hint}</span> : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {o.badge ? (
                      <span className="rounded-full bg-mint/25 px-1.5 py-0.5 text-[13px] font-semibold text-mint-ink">
                        {o.badge}
                      </span>
                    ) : null}
                    {selected ? <Check className="h-3.5 w-3.5 text-pos-accent" aria-hidden="true" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
