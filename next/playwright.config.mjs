import { defineConfig, devices } from "@playwright/test"

// Browser tests run against the local stack that local-dev.sh starts (Next, worker, signaling
// server, MongoDB) plus the transfer.zip-node storage server. Nothing is started from here.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.js",
  outputDir: "./e2e/.artifacts/results",
  // One browser at a time. Parallel headless browsers against the dev server have frozen this machine.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // The dev server compiles each route on first visit, so the first navigation is slow.
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { outputFolder: "./e2e/.artifacts/report", open: "never" }]],
  globalSetup: "./e2e/support/globalSetup.js",
  globalTeardown: "./e2e/support/globalTeardown.js",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    navigationTimeout: 120_000,
    actionTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "flows", testIgnore: "**/sweep.spec.js" },
    // Screenshots of every page for visual review. Not a pass/fail gate on its own.
    { name: "sweep", testMatch: "**/sweep.spec.js" },
  ],
})
