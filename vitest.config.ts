import { availableParallelism } from "node:os";
import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontsPlugin } from "./scripts/fonts/fontsPlugin.mjs";
import { themesPlugin } from "./scripts/themes/themesPlugin.mjs";
import { changelogPlugin } from "./scripts/release/changelogPlugin.mjs";

const calendarIntegrationTests = "src/features/calendar/*.test.tsx";

export default defineConfig({
  plugins: [react(), tailwindcss(), changelogPlugin("."), fontsPlugin("."), themesPlugin(".")],
  test: {
    environment: "jsdom",
    setupFiles: "./src/test.setup.ts",
    maxWorkers: Math.min(4, Math.max(1, availableParallelism() - 1)),
    projects: [
      {
        extends: true,
        test: { name: "unit", exclude: [...configDefaults.exclude, calendarIntegrationTests] },
      },
      {
        extends: true,
        test: { name: "integration", include: [calendarIntegrationTests], testTimeout: 15_000 },
      },
    ],
  },
});
