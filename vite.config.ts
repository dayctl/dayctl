import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fontsPlugin } from "./scripts/fonts/fontsPlugin.mjs";
import { themesPlugin } from "./scripts/themes/themesPlugin.mjs";
import { changelogPlugin } from "./scripts/release/changelogPlugin.mjs";
declare const process: { env: Record<string, string | undefined>; cwd: () => string };
const host = process.env.TAURI_DEV_HOST;

export default defineConfig(() => ({
  plugins: [
    react(),
    tailwindcss(),
    changelogPlugin(process.cwd()),
    fontsPlugin(process.cwd()),
    themesPlugin(process.cwd()),
  ],

  clearScreen: false,
  cacheDir: process.env.YELLOWEY_VITE_CACHE_DIR,

  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
