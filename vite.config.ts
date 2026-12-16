import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

/**
 * Demo or REST is decided at build time so a REST build never contains the demo store,
 * its seed data, or the demo sign-in shortcuts. Unset VITE_BACKEND_MODE means demo only
 * for the dev server and `--mode demo`; every other build is REST.
 */
function isDemoBuild(command: "build" | "serve", mode: string): boolean {
  const raw = (loadEnv(mode, process.cwd(), "VITE_").VITE_BACKEND_MODE ?? "").trim().toLowerCase();
  if (raw === "demo") return true;
  if (raw === "rest" || mode === "rest") return false;
  return command === "serve" || mode === "demo";
}

export default defineConfig(({ command, mode }) => ({
  define: {
    __ADMINX_DEMO__: JSON.stringify(isDemoBuild(command, mode)),
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 3300,
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return "react";
          if (/node_modules\/(recharts|d3-.*|victory-vendor)\//.test(id)) return "charts";
          if (/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return "motion";
          if (id.includes("node_modules/@tanstack/")) return "query";
          if (id.includes("node_modules/@radix-ui/")) return "radix";
          return undefined;
        },
      },
    },
  },
}));
