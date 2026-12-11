import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { changelogPlugin } from "./scripts/release/changelogPlugin.mjs";

export default defineConfig({
  plugins: [react(), tailwindcss(), changelogPlugin(".")],
  test: { environment: "jsdom", setupFiles: "./src/test.setup.ts", maxWorkers: 4 },
});
