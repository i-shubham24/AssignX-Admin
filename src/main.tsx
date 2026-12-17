import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Fonts are bundled with the app so the console loads nothing from third-party hosts.
import "@fontsource-variable/outfit";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import App from "./App";
import { reloadPageForNewDeploy } from "./lib/lazy-with-retry";

// A fresh deploy can remove a chunk an open tab expects. Reload once instead of breaking.
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadPageForNewDeploy();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
