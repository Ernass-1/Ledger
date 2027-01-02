import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  retries: 0,
  maxFailures: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 3 : undefined,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop-chromium", testMatch: /(?:feature-coverage|cloud-backups|ledger)\\.spec\\.js/, use: { browserName: "chromium", viewport: { width: 1280, height: 800 } } },
    { name: "mobile-chromium", testMatch: /mobile-navigation\\.spec\\.js/, use: { browserName: "chromium", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: "desktop-webkit", testMatch: /ledger\.spec\.js/, use: { browserName: "webkit", viewport: { width: 1280, height: 800 } } }
  ],
  webServer: [
    { command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort", url: "http://127.0.0.1:4173", reuseExistingServer: !process.env.CI, timeout: 120000 },
    { command: "npm run dev -- --host 127.0.0.1 --port 4174 --strictPort", url: "http://127.0.0.1:4174/Ledger/", reuseExistingServer: !process.env.CI, timeout: 120000 }
  ]
});
