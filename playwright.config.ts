/* Browser tests against the production build and a throwaway database. No model
   is called: an empty key wins over .env.local. */
import { defineConfig } from "@playwright/test";

const PORT = 8799;
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  outputDir: ".e2e/results",
  /* One database, so one test at a time and in file order. */
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  /* A busy laptop can take more than the usual five seconds to sign someone in. */
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 900 }, trace: "retain-on-failure", timezoneId: "Asia/Dhaka" },
  webServer: {
    command: "rm -rf .e2e/db && mkdir -p .e2e/db && npx vite build --logLevel error && npx tsx server/node.ts",
    url: `http://localhost:${PORT}/api/health`,
    env: { NODE_ENV: "production", PORT: String(PORT), DATABASE_URL: "file:.e2e/db/test.db", LLM_API_KEY: "", AI_MODE: "off" },
    timeout: 90_000,
  },
});
