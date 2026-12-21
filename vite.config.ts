import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { copyFileSync, existsSync, readFileSync } from "fs";
import { defineConfig, type Plugin } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* Swagger UI for /api-docs, served from our own domain so the CSP needs no CDN. */
const SWAGGER = ["swagger-ui-bundle.js", "swagger-ui.css"];
const swaggerDir = path.resolve(__dirname, "node_modules/swagger-ui-dist");
const swaggerUi = (): Plugin => ({
  name: "swagger-ui",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const file = SWAGGER.find((f) => req.url === `/api-docs/${f}`);
      if (!file) return next();
      res.setHeader("Content-Type", file.endsWith(".css") ? "text/css" : "text/javascript");
      res.end(readFileSync(path.join(swaggerDir, file)));
    });
  },
  writeBundle(options) {
    const out = path.join(options.dir ?? path.resolve(__dirname, "dist"), "api-docs");
    for (const f of SWAGGER) if (existsSync(path.join(swaggerDir, f))) copyFileSync(path.join(swaggerDir, f), path.join(out, f));
  },
});

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), swaggerUi()],
  // keep every asset a file, so the Content-Security-Policy in vercel.json needs no data: fonts
  build: { assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://localhost:8787" } },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
