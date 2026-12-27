import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT) || 4173;
const outDir = `node_modules/.cache/dayctl-browser-tests/${port}`;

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
    command: `vite build --mode development --minify false --outDir ${outDir} --emptyOutDir && vite preview --outDir ${outDir} --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    url: `http://127.0.0.1:${port}`,
    env: { NODE_ENV: "development" },
    timeout: 60_000,
  },
});
