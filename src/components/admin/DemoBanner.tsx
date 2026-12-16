import { AlertTriangle } from "lucide-react";
import { env } from "@/lib/env";

/**
 * A deployed build running on sample data must never pass for the real console.
 * Shown on every screen, including sign-in, whenever a demo build runs outside the dev server.
 */
export function DemoBanner() {
  if (!env.demoInProduction) return null;
  return (
    <div
      role="alert"
      className="sticky top-0 z-[110] flex items-center justify-center gap-2 bg-warning-dot px-4 py-1.5 text-[12.5px] font-bold text-[#141416]"
    >
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      Demo build on sample data. Not connected to Assign Experts systems. Do not enter real information.
    </div>
  );
}
