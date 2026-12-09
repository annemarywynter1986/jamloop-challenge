import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3000);
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`;
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  // The app keeps all data in one in-memory store per server process, so
  // tests isolate themselves with unique campaign names rather than resets.
  fullyParallel: true,
  workers: isCI ? 2 : undefined,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: isCI
    ? [["list"], ["html", { open: "never" }], ["junit", { outputFile: "test-results/junit.xml" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    // Pin the browser clock zone so list dates (rendered in UTC) are
    // deterministic. See QUALITY_FINDINGS.md, observation A.
    timezoneId: "UTC",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], timezoneId: "UTC" },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    // `next build` currently fails on a lint error in src/lib/mock-db.ts
    // (QUALITY_FINDINGS.md, BUG-002), so the suite runs against the dev server.
    command: "pnpm dev",
    url: `${BASE_URL}/login`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
