import path from "node:path";
import { generateFontStyles } from "./generate.mjs";

const publicId = "virtual:dayctl-fonts.css";
const resolvedId = `\0${publicId}`;

export function fontsPlugin(root) {
  return {
    name: "dayctl-fonts",
    resolveId(id) {
      return id === publicId ? resolvedId : null;
    },
    load(id) {
      if (id !== resolvedId) return null;
      this.addWatchFile(path.resolve(root, "config/fonts.json"));
      return generateFontStyles(path.resolve(root));
    },
  };
}
