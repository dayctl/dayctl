import { defineConfig, devices } from "@playwright/test";

const configuredPort = Number(process.env.PLAYWRIGHT_PORT ?? 1420);
const port =
  Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535
    ? configuredPort
    : 1420;

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "**/*.pw.ts",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 20_000,
  reporter: "list",
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? "test-results",
  use: {
    ...devices["Desktop Safari"],
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "webkit", use: { browserName: "webkit" } },
    { name: "performance", testDir: "./tests/performance", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: `pnpm dev --host 127.0.0.1 --port ${port}${port === 1420 ? "" : " --bypass-lock"}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    env: port === 1420 ? {} : { DAYCTL_VITE_CACHE_DIR: "node_modules/.vite-browser" },
    timeout: 30_000,
  },
});
