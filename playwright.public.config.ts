import{defineConfig,devices}from"@playwright/test";
export default defineConfig({testDir:process.env.LEGACY_E2E === "1" ? "./e2e-public" : "./e2e",
  testMatch:process.env.LEGACY_E2E === "1" ? /phase3\.spec\.ts$/ : /sales-(?:redesign|feedback|quality|holdout)\.spec\.ts$/,
  use:{baseURL:process.env.PLAYWRIGHT_PUBLIC_URL || "https://yukichi1103.github.io/real-estate-ai-analyzer/"},
  projects:[{name:"public-desktop",use:{...devices["Desktop Chrome"],channel:process.env.PLAYWRIGHT_CHANNEL || "chrome",viewport:{width:1440,height:900}}},{name:"public-mobile",use:{...devices["Pixel 7"],channel:process.env.PLAYWRIGHT_CHANNEL || "chrome",viewport:{width:390,height:844}}}]});
