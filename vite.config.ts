import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Caminhos relativos: funciona em usuario.github.io/repositorio/
  base: "./",
  plugins: [react(), tailwindcss()],
  // Porta fixa: os dados salvos no navegador dependem do endereço
  server: { host: "localhost", port: 5173, strictPort: true },
});
