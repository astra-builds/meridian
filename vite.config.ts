import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // keep every asset a file, so the Content-Security-Policy in vercel.json needs no data: fonts
  build: { assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://localhost:8787", "/voice": { target: "http://127.0.0.1:7860", ws: true } } },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
