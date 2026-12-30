import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  testMatch: process.env.LEGACY_E2E === "1" ? /(?:mvp|sales-sheet|customer-portfolio-report|phase8-practice)\.spec\.ts$/ : /sales-(?:redesign|feedback|quality|holdout)\.spec\.ts$/,
  webServer: { command: "npm run dev -- --hostname 127.0.0.1 --port 3107", url: "http://127.0.0.1:3107", reuseExistingServer: true },
  use: { baseURL: "http://127.0.0.1:3107", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: "chrome" } },
  ],
});
