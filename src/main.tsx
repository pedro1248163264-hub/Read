import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { restoreFiles } from "./store";
import "@fontsource/opendyslexic/latin-400.css";
import "./index.css";

restoreFiles().then(() => ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
));

// Permite instalar o app e abrir sem internet (só na versão publicada)
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js");
}
