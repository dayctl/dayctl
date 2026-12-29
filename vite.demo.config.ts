import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
import application from "./vite.config.ts";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig((environment) =>
  mergeConfig(application(environment), {
    base: "./",
    resolve: {
      alias: [
        {
          find: /^@tauri-apps\/.+$/,
          replacement: fromRoot("src/platform/browser/nativeUnavailable.ts"),
        },
      ],
    },
    build: {
      outDir: "node_modules/.cache/dayctl-browser-demo",
      emptyOutDir: true,
      modulePreload: { polyfill: false },
      rolldownOptions: { input: fromRoot("demo.html") },
    },
  }),
);
