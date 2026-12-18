import fs from "node:fs";
import path from "node:path";
import { parseChangelog } from "./changelog.mjs";

const publicId = "virtual:dayctl-changelog";
const resolvedId = `\0${publicId}`;

export function changelogPlugin(root) {
  const source = path.join(root, "CHANGELOG.md");
  return {
    name: "dayctl-changelog",
    resolveId(id) {
      return id === publicId ? resolvedId : null;
    },
    load(id) {
      if (id !== resolvedId) return null;
      const { releases } = parseChangelog(fs.readFileSync(source, "utf8"));
      return `export const changelog = ${JSON.stringify(releases)};`;
    },
    configureServer(server) {
      server.watcher.add(source);
      server.watcher.on("change", (file) => {
        if (path.resolve(file) !== source) return;
        const module = server.moduleGraph.getModuleById(resolvedId);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: "full-reload" });
      });
    },
  };
}
