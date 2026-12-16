import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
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
