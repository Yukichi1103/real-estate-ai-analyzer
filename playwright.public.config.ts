import{defineConfig,devices}from"@playwright/test";
export default defineConfig({testDir:"./e2e-public",use:{baseURL:"https://yukichi1103.github.io/real-estate-ai-analyzer/"},projects:[{name:"public-desktop",use:{...devices["Desktop Chrome"],channel:"chrome",viewport:{width:1440,height:900}}},{name:"public-mobile",use:{...devices["Pixel 7"],channel:"chrome",viewport:{width:390,height:844}}}]});
