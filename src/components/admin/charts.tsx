import { cn } from "@/lib/cn";

const DONUT_PALETTE = ["#52B0F8", "#5FE88A", "#A9D6FB", "#A8F2C0", "rgb(var(--pos-ink))", "#7C3AED", "#F59E0B"];

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  displayValue?: string;
}

export function SynTaxDonut({
  data,
  centerLabel,
  centerValue,
  className,
}: {
  data: DonutSlice[];
  centerLabel: string;
  centerValue: string;
  className?: string;
}) {
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0);
  const r = 38;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className={cn("flex flex-col items-center gap-5 min-[420px]:flex-row", className)}>
      <div className="relative h-[144px] w-[144px] shrink-0">
        {total <= 0 ? (
          <div className="h-full w-full rounded-full border-[16px] border-pos-muted" aria-hidden="true" />
        ) : (
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={`${centerLabel}: ${centerValue}`}>
            {data.map((d, i) => {
              const len = (Math.max(0, d.value) / total) * c;
              const seg = (
                <circle
                  key={d.key}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={DONUT_PALETTE[i % DONUT_PALETTE.length]}
                  strokeWidth="16"
                  strokeDasharray={`${Math.max(0, len - 0.8)} ${c}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return seg;
            })}
          </svg>
        )}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[13px] text-pos-ink/60">{centerLabel}</span>
          <span className="text-[16px] font-semibold tabular text-pos-ink">{centerValue}</span>
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-2 text-[14px]">
        {data.map((d, i) => (
          <li key={d.key} className="flex min-w-0 items-center gap-2">
            <i className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: DONUT_PALETTE[i % DONUT_PALETTE.length] }} aria-hidden="true" />
            <span className="truncate text-pos-ink/80">{d.label}</span>
            <span className="ml-auto shrink-0 pl-2 tabular text-pos-ink/65">{d.displayValue ?? d.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
