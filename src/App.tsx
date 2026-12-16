import { Suspense } from "react";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlay";
import { ConfigErrorScreen, RootErrorBoundary } from "@/components/admin/ConfigErrorScreen";
import { DemoBanner } from "@/components/admin/DemoBanner";
import { createQueryClient } from "@/lib/query-client";
import { env } from "@/lib/env";
import { SessionProvider } from "@/providers/SessionProvider";
import { AppRoutes } from "@/routes";

const queryClient = createQueryClient();

export default function App() {
  if (env.configError) {
    return <ConfigErrorScreen />;
  }

  return (
    <RootErrorBoundary>
      <DemoBanner />
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <BrowserRouter>
            <SessionProvider>
              <Suspense fallback={null}>
                <AppRoutes />
              </Suspense>
            </SessionProvider>
          </BrowserRouter>
          <Toaster position="bottom-right" richColors closeButton />
        </TooltipProvider>
      </QueryClientProvider>
    </RootErrorBoundary>
  );
}
