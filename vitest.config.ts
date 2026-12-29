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

const setupFiles = "./src/test.setup.ts";

export default defineConfig({
  plugins: [react(), tailwindcss(), changelogPlugin("."), fontsPlugin("."), themesPlugin(".")],
  test: {
    maxWorkers: Math.min(4, Math.max(1, availableParallelism() - 1)),
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          setupFiles,
          include: ["src/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "components",
          environment: "jsdom",
          setupFiles,
          include: ["src/**/*.test.tsx"],
          exclude: [...configDefaults.exclude, calendarIntegrationTests],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "jsdom",
          setupFiles,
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
