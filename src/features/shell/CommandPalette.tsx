import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Lock, Moon, Search, Sun } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { ADMIN_NAV } from "@/routes/nav";
import { useUiStore } from "@/stores/useUiStore";
import { useSession } from "@/providers/session";

export function CommandPalette() {
  const navigate = useNavigate();
  const open = useUiStore((s) => s.commandOpen);
  const setOpen = useUiStore((s) => s.setCommandOpen);
  const dark = useUiStore((s) => s.dark);
  const toggleDark = useUiStore((s) => s.toggleDark);
  const { operator, locked, lockSession } = useSession();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if ((!operator || locked) && open) {
      setOpen(false);
    }
  }, [operator, locked, open, setOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!operator || locked) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [operator, locked, open, setOpen]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ADMIN_NAV.filter(
      (n) => !needle || n.label.toLowerCase().includes(needle) || n.keywords.includes(needle),
    );
  }, [query]);

  if (!operator || locked) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <DialogContent title="Quick navigation" description="Jump to any AdminX console screen or command.">
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pos-ink/50" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search screens, P&L, audit log, config..."
              aria-label="Search commands"
              className="h-10 w-full rounded-full border border-pos-line bg-pos-muted pl-10 pr-4 text-[13.5px] text-pos-ink outline-none focus:border-pos-accent"
            />
          </div>

          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {results.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setQuery("");
                      navigate(item.to);
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-left text-[13.5px] text-pos-ink transition-colors hover:bg-pos-tint"
                  >
                    <Icon className="h-4 w-4 text-pos-accent" aria-hidden="true" />
                    <span className="flex-1 font-medium">{item.label}</span>
                    <span className="text-[11.5px] text-pos-ink/50">{item.group}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-pos-ink/40" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
            {results.length === 0 ? (
              <li className="px-3 py-6 text-center text-[13px] text-pos-ink/55">No matching screen found.</li>
            ) : null}
          </ul>

          <div className="flex flex-wrap gap-2 border-t border-pos-line pt-3">
            <button
              type="button"
              onClick={() => {
                toggleDark();
                setOpen(false);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-pos-line px-3 py-1.5 text-xs font-medium text-pos-ink hover:bg-pos-muted"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {dark ? "Switch to light mode" : "Switch to dark mode"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                lockSession();
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-pos-line px-3 py-1.5 text-xs font-medium text-pos-ink hover:bg-pos-muted"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock console
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
