import { defineConfig } from "@playwright/test";
import { APP_PORT } from "./tests/e2e/config";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  outputDir: "test-results",
  timeout: 45_000,
  workers: 4,
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://localhost:${APP_PORT}`, channel: "chromium", trace: "retain-on-failure" },
});
