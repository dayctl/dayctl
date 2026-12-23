import { availableParallelism } from "node:os";
import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontsPlugin } from "./scripts/fonts/fontsPlugin.mjs";
import { themesPlugin } from "./scripts/themes/themesPlugin.mjs";
import { changelogPlugin } from "./scripts/release/changelogPlugin.mjs";

const calendarIntegrationTests = "src/features/calendar/*.test.tsx";
const infrastructureTests = "scripts/**/*.test.{js,mjs,cjs,ts,mts,cts}";
const distributionTests = "scripts/homebrew/**/*.test.{js,mjs,cjs,ts,mts,cts}";

const applicationEnvironment = {
  environment: "jsdom" as const,
  setupFiles: "./src/test.setup.ts",
};

export default defineConfig({
  plugins: [react(), tailwindcss(), changelogPlugin("."), fontsPlugin("."), themesPlugin(".")],
  test: {
    maxWorkers: Math.min(4, Math.max(1, availableParallelism() - 1)),
    projects: [
      {
        extends: true,
        test: {
          ...applicationEnvironment,
          name: "unit",
          exclude: [...configDefaults.exclude, calendarIntegrationTests, infrastructureTests],
        },
      },
      {
        extends: true,
        test: {
          ...applicationEnvironment,
          name: "integration",
          include: [calendarIntegrationTests],
          testTimeout: 15_000,
        },
      },
      {
        extends: true,
        test: {
          name: "infrastructure",
          environment: "node",
          include: [infrastructureTests],
          exclude: [...configDefaults.exclude, distributionTests],
          fileParallelism: false,
        },
      },
      {
        extends: true,
        test: {
          name: "distribution",
          environment: "node",
          include: [distributionTests],
          fileParallelism: false,
          testTimeout: 15_000,
        },
      },
    ],
  },
});
