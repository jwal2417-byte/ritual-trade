import "./lib/store";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { registerServiceWorker } from "./lib/pwa";
import { freshStart } from "./lib/freshStart";

// The store import comes first on purpose: earlier versions must not be read (or shown) before the
// one-time fresh start has wiped their data, so the app always begins empty on first open.
void freshStart().finally(() => {
  registerServiceWorker();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
});
