import { defineConfig } from "vitest/config";
import base from "./vitest.config.mjs";

// Real route handlers, models and queries against a real MongoDB. Each test file
// gets its own throwaway database. Run with `npm run test:integration`.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ["tests/integration/**/*.test.js"],
    exclude: ["**/node_modules/**"],
    setupFiles: ["tests/integration/setup.js"],
    // App code logs freely. Only show it for a test that failed.
    silent: "passed-only",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
