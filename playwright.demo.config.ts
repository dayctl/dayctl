import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_DEMO_PORT) || 4174;

export default defineConfig({
  testDir: "./tests/demo",
  testMatch: "**/*.pw.ts",
  timeout: 20_000,
  reporter: "list",
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? "test-results",
  use: {
    ...devices["Desktop Safari"],
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1400, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `vite preview --config vite.demo.config.ts --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/demo.html`,
    timeout: 30_000,
  },
});
