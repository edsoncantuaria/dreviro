import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:8791" },
  webServer: {
    command: "npm run build && PORT=8791 DATVIK_DB=/tmp/datvik-e2e.db npx tsx server/index.ts",
    url: "http://127.0.0.1:8791/api/health",
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
