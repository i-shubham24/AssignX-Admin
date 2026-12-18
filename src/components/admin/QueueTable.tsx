import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { useWide } from "@/lib/use-media";
import { EmptyState, ErrorState, SkeletonRows } from "./kit";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  sort?: (row: T) => string | number;
  className?: string;
  align?: "left" | "right";
  width?: string;
  /** On phones, rows become cards: hide this column there. */
  hideOnCard?: boolean;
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
  const wide = useWide();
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

  if (!wide) {
    // Phones: each row is a compact card. The first column is the title line.
    const [head, ...rest] = columns.filter((c) => !c.hideOnCard);
    return (
      <ul className="divide-y divide-pos-line/70" aria-label={caption}>
        {sorted.map((row) => {
          const to = href?.(row);
          const interactive = Boolean(to || onRowClick);
          const trigger = () => {
            if (to) navigate(to);
            else if (onRowClick) onRowClick(row);
          };
          return (
            <li
              key={rowKey(row)}
              tabIndex={interactive ? 0 : undefined}
              onClick={interactive ? trigger : undefined}
              onKeyDown={
                interactive
                  ? (e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        trigger();
                      }
                    }
                  : undefined
              }
              className={cn(
                "px-4 py-3.5 text-[14px]",
                interactive && "cursor-pointer active:bg-pos-muted focus-visible:bg-pos-muted focus-visible:outline-none",
                rowClassName?.(row),
              )}
            >
              {head ? <div className="min-w-0">{head.cell(row)}</div> : null}
              {rest.length ? (
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                  {rest.map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-[13px] text-pos-ink/50">{c.header}</dt>
                      <dd className="min-w-0 break-words text-[13px]">{c.cell(row)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="pos-table w-full border-separate border-spacing-0 text-left text-[14px]">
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
                    "h-10 px-4 text-[13px] first:pl-5 last:pr-5",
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
                        "group -mx-1.5 inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:text-pos-ink",
                        active && "text-pos-ink",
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
        <tbody>
          {sorted.map((row) => {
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
                  interactive && "cursor-pointer hover:bg-pos-muted/60 focus-visible:bg-pos-muted focus-visible:outline-none",
                  rowClassName?.(row),
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "border-b border-pos-line/60 px-4 py-3 align-middle first:pl-5 last:pr-5",
                      c.align === "right" && "text-right",
                      c.className,
                    )}
                  >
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
