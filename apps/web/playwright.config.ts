import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests of the visitor tasks, in a real browser against Vite's dev
 * server and the fixture API (e2e/fixture-api-server.ts): no database, no network.
 * PLAYWRIGHT_CHROME_PATH picks a local Chrome (e.g. Chrome for Testing); without
 * it, Playwright's own Chromium is used (`bunx playwright install chromium`).
 */
// Overridable so two worktrees can run their browser tests at once without sharing servers.
const API_PORT = Number(process.env["E2E_API_PORT"] ?? 3999);
const WEB_PORT = Number(process.env["E2E_WEB_PORT"] ?? 5199);
const chromePath = process.env["PLAYWRIGHT_CHROME_PATH"];

export default defineConfig({
  testDir: "e2e",
  // Not *.test.ts or *.spec.ts, so `bun test` leaves these to Playwright.
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: process.env["CI"] !== undefined,
  retries: process.env["CI"] === undefined ? 0 : 1,
  reporter: process.env["CI"] === undefined ? "list" : [["github"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    timezoneId: "UTC",
    locale: "en-GB",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(chromePath === undefined ? {} : { launchOptions: { executablePath: chromePath } }),
      },
    },
  ],
  webServer: [
    {
      command: `bun e2e/fixture-api-server.ts`,
      url: `http://127.0.0.1:${API_PORT}/api/sources`,
      env: { E2E_API_PORT: String(API_PORT) },
      reuseExistingServer: process.env["CI"] === undefined,
    },
    {
      command: `bunx --bun vite --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${WEB_PORT}/`,
      env: { API_ORIGIN: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: process.env["CI"] === undefined,
    },
  ],
});
