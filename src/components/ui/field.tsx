import { forwardRef, useId } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-[10px] border border-pos-line bg-pos-surface px-3 text-[16px] text-pos-ink transition-[border-color,box-shadow] placeholder:text-pos-ink/45 hover:border-pos-ink/25 sm:text-[14px] focus-visible:border-pos-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-pos-accent/20 disabled:cursor-not-allowed disabled:bg-pos-muted disabled:text-pos-ink/50 aria-invalid:border-danger-dot aria-invalid:ring-danger-dot/20";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(control, "h-11 sm:h-9", className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(control, "min-h-20 resize-y py-2 leading-relaxed", className)} {...props} />;
  },
);

export function Field({
  label,
  hint,
  error,
  required,
  className,
  aside,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | null;
  required?: boolean;
  className?: string;
  aside?: React.ReactNode;
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-semibold text-pos-ink/85">
          {label}
          {required ? (
            <span className="ml-0.5 text-danger-ink" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {aside}
      </div>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={errorId} role="alert" aria-live="polite" className="text-[13px] font-medium text-danger-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[13px] text-pos-ink/55">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn("group flex cursor-pointer items-start gap-2.5 rounded-md py-1", disabled && "cursor-not-allowed opacity-60", className)}
    >
      <span className="relative mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center">
        <input
          id={id}
          type="checkbox"
          className="peer absolute inset-0 cursor-pointer appearance-none rounded-[5px] border-[1.5px] border-pos-line bg-pos-surface transition-colors checked:border-pos-accent checked:bg-pos-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky disabled:cursor-not-allowed"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <svg viewBox="0 0 12 12" className="pointer-events-none relative h-3 w-3 text-white opacity-0 peer-checked:opacity-100" aria-hidden="true">
          <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-pos-ink">{label}</span>
        {description ? <span className="block text-[13px] text-pos-ink/60">{description}</span> : null}
      </span>
    </label>
  );
}
