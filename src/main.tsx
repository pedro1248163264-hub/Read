import React from "react";
import ReactDOM from "react-dom/client";
import type { ReactNode } from "react";
import App from "./App";
import { clearFiles, restoreFiles } from "./store";
import "@fontsource/opendyslexic/latin-400.css";
import "./index.css";

class ErrorBoundary extends React.Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("Margem failed to render", error);
  }

  render() {
    if (this.state.error) {
      let english = false;
      try {
        english = JSON.parse(localStorage.getItem("margem-state-v1") ?? "{}").pref?.language === "English";
      } catch {
        // Keep the default Portuguese recovery screen if saved preferences cannot be read.
      }
      return (
        <div
          style={{
            height: "100%",
            display: "grid",
            placeContent: "center",
            gap: 12,
            padding: 24,
            textAlign: "center",
            fontFamily: "system-ui, sans-serif",
            color: "#282824",
            background: "#f5f3ee",
          }}
        >
          <h1 style={{ margin: 0, fontSize: 20 }}>
            {english ? "The reading room could not be opened" : "Não foi possível abrir a biblioteca"}
          </h1>
          <p style={{ margin: 0, color: "#68675e" }}>
            {english
              ? "An unexpected error prevented the reader from opening."
              : "Um erro inesperado impediu a abertura do leitor."}
          </p>
          <button
            style={{
              justifySelf: "center",
              padding: "8px 14px",
              border: 0,
              borderRadius: 6,
              background: "#4e624c",
              color: "#fff",
              cursor: "pointer",
            }}
            onClick={() => {
              try {
                localStorage.removeItem("margem-state-v1");
              } finally {
                void clearFiles().catch(() => {}).finally(() => location.reload());
              }
            }}
          >
            {english ? "Reset local data" : "Redefinir dados locais"}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Mesmo se o IndexedDB falhar, o app precisa renderizar.
restoreFiles()
  .catch(() => {})
  .then(() =>
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </React.StrictMode>,
    ),
  );

// Permite instalar o app e abrir sem internet (só na versão publicada)
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js")
    .catch((error) => console.warn("Offline support could not be enabled.", error));
}
