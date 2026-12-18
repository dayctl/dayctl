import path from "node:path";
import { generateThemeStyles } from "./generate.mjs";

const publicId = "virtual:dayctl-themes.css";
const resolvedId = `\0${publicId}`;

export function themesPlugin(root) {
  return {
    name: "dayctl-themes",
    resolveId(id) {
      return id === publicId ? resolvedId : null;
    },
    load(id) {
      if (id !== resolvedId) return null;
      this.addWatchFile(path.resolve(root, "config/themes.json"));
      return generateThemeStyles(path.resolve(root));
    },
  };
}
