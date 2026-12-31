import { defineConfig } from "@playwright/test";
import { APP_PORT } from "./tests/e2e/config";

// Two suites:
//  - auth: production builds against a stub Supabase (see tests/e2e/global-setup.ts)
//  - app:  the tabbed app in local mode (in-process database, sample league)
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  outputDir: "test-results",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 4,
  reporter: "list",
  use: { channel: "chromium", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "auth", testMatch: /auth\.spec\.ts/, fullyParallel: true, timeout: 45_000, use: { baseURL: `http://localhost:${APP_PORT}` } },
    { name: "warmup", testMatch: /warmup\.setup\.ts/, use: { baseURL: "http://localhost:3000" } },
    { name: "app", testMatch: /(design|tabs|avatars|everyday|messaging|garden|smooth|bank|mobile|social|media)\.spec\.ts/, fullyParallel: false, dependencies: ["warmup"], use: { baseURL: "http://localhost:3000" } },
  ],
  webServer: { command: "npm run dev:local", url: "http://localhost:3000/login", reuseExistingServer: !process.env.CI, timeout: 60_000 },
});
