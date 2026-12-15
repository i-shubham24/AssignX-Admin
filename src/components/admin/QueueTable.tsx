import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { EmptyState, ErrorState, SkeletonRows } from "./kit";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  sort?: (row: T) => string | number;
  className?: string;
  align?: "left" | "right";
  width?: string;
}

export function QueueTable<T>({
  rows,
  columns,
  rowKey,
  href,
  onRowClick,
  loading,
  error,
  onRetry,
  empty,
  rowClassName,
  caption,
}: {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  href?: (row: T) => string;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty: { icon?: React.ReactNode; title: string; body?: React.ReactNode; action?: React.ReactNode };
  rowClassName?: (row: T) => string | undefined;
  caption: string;
}) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  const sorted = useMemo(() => {
    if (!rows || !sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    return [...rows].sort((a, b) => {
      const va = col.sort!(a);
      const vb = col.sort!(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [rows, sort, columns]);

  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (loading || !sorted) return <SkeletonRows rows={6} />;
  if (sorted.length === 0) return <EmptyState {...empty} />;

  return (
    <div className="overflow-x-auto px-4 pb-4 pt-1">
      <table className="pos-table w-full border-separate border-spacing-0 text-left text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  style={c.width ? { width: c.width } : undefined}
                  className={cn(
                    "h-10 px-3.5 text-[12px] tracking-[0.02em]",
                    c.align === "right" && "text-right",
                    c.className,
                  )}
                  aria-sort={active ? (sort?.dir === 1 ? "ascending" : "descending") : undefined}
                >
                  {c.sort ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))
                      }
                      className={cn(
                        "group inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 -mx-1.5 text-white/90 transition-colors hover:bg-white/12 hover:text-white",
                        active && "text-mint",
                      )}
                    >
                      {c.header}
                      {active ? (
                        sort?.dir === 1 ? (
                          <ArrowUp className="h-3 w-3 shrink-0" />
                        ) : (
                          <ArrowDown className="h-3 w-3 shrink-0" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 shrink-0 opacity-45 transition-opacity group-hover:opacity-90" />
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-pos-line/70">
          {sorted.map((row, idx) => {
            const to = href?.(row);
            const interactive = Boolean(to || onRowClick);
            const trigger = () => {
              if (to) navigate(to);
              else if (onRowClick) onRowClick(row);
            };
            return (
              <tr
                key={rowKey(row)}
                tabIndex={interactive ? 0 : undefined}
                onClick={interactive ? trigger : undefined}
                onKeyDown={
                  interactive
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          trigger();
                        }
                      }
                    : undefined
                }
                className={cn(
                  "transition-colors",
                  idx % 2 === 1 ? "bg-pos-muted/40" : "bg-pos-surface",
                  interactive && "cursor-pointer hover:bg-pos-tint/70 focus-visible:bg-pos-tint/80 focus-visible:outline-none",
                  rowClassName?.(row),
                )}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-3.5 py-3 align-middle", c.align === "right" && "text-right", c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
