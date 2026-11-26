import { defineConfig, devices } from "@playwright/test";

const MOBILE_SPECS = /\.mobile\.spec\.ts$/;

export default defineConfig({
  testDir: "./e2e-web",
  timeout: 30_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5175",
    headless: true,
    channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || undefined,
    screenshot: "only-on-failure",
    trace: "retain-on-failure"
  },
  projects: [
    {
      name: "desktop",
      testIgnore: MOBILE_SPECS,
      use: { viewport: { width: 1440, height: 900 } }
    },
    {
      // Chromium-based phone: touch gestures are driven through the DevTools protocol.
      name: "mobile",
      testMatch: MOBILE_SPECS,
      use: { ...devices["Pixel 7"] }
    }
  ],
  webServer: {
    command: "npm run dev -w app -- --host 127.0.0.1 --port 5175 --strictPort",
    url: "http://127.0.0.1:5175",
    reuseExistingServer: false,
    timeout: 30_000
  }
});
