import { lstat, readFile, realpath } from "node:fs/promises";
import { build } from "vite";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { readFontManifest } from "../fonts/generate.mjs";

function isWithin(parent, target) {
  const difference = relative(parent, target);
  return (
    difference === "" ||
    (difference !== ".." && !difference.startsWith(`..${sep}`) && !isAbsolute(difference))
  );
}

function packageForModule(filename, packageRoots) {
  let match;

  for (const candidate of packageRoots) {
    if (
      isWithin(candidate.path, filename) &&
      (!match || candidate.path.length > match.path.length)
    ) {
      match = candidate;
    }
  }

  return match;
}

export async function collectBundledPackageVersions(moduleIds, report, modulesDirectory) {
  const modulesRoot = await realpath(modulesDirectory);
  const packageRoots = [];

  for (const [license, entries] of Object.entries(report)) {
    for (const entry of entries) {
      for (const path of entry.paths) {
        if (typeof path !== "string" || !isAbsolute(path)) {
          throw new Error(`Invalid package path: ${entry.name}`);
        }

        const directory = await realpath(path);
        if (!isWithin(modulesRoot, directory) || !(await lstat(directory)).isDirectory()) {
          throw new Error(`Package path escapes node_modules: ${entry.name}`);
        }

        const manifestCandidate = `${directory}/package.json`;
        const manifestStat = await lstat(manifestCandidate);
        if (!manifestStat.isFile() || manifestStat.size === 0 || manifestStat.size > 1024 * 1024) {
          throw new Error(`Invalid package manifest: ${entry.name}`);
        }
        const manifestPath = await realpath(manifestCandidate);
        if (!isWithin(directory, manifestPath)) {
          throw new Error(`Package manifest escapes its directory: ${entry.name}`);
        }

        let manifest;
        try {
          manifest = JSON.parse(await readFile(manifestPath, "utf8"));
        } catch {
          throw new Error(`Invalid package manifest: ${entry.name}`);
        }

        if (
          manifest.name !== entry.name ||
          manifest.license !== license ||
          !entry.versions.includes(manifest.version)
        ) {
          throw new Error(`Package metadata mismatch: ${entry.name}`);
        }

        packageRoots.push({ path: directory, name: entry.name, version: manifest.version });
      }
    }
  }

  const packages = new Set();

  for (const moduleId of moduleIds) {
    if (
      typeof moduleId !== "string" ||
      !isAbsolute(moduleId) ||
      !moduleId.includes(`${sep}node_modules${sep}`)
    ) {
      continue;
    }

    const filename = await realpath(resolve(moduleId.split("?", 1)[0]));
    const match = packageForModule(filename, packageRoots);
    if (!match) throw new Error(`Bundled package is missing from license report: ${moduleId}`);
    packages.add(`${match.name}@${match.version}`);
  }

  if (packages.size === 0) throw new Error("Frontend bundle contains no reported dependencies.");
  return [...packages].sort();
}

export async function inspectFrontendBundle(rootDirectory, report) {
  const result = await build({
    configFile: `${rootDirectory}/vite.config.ts`,
    root: rootDirectory,
    build: { write: false, sourcemap: true },
  });
  const output = Array.isArray(result) ? result.flatMap((item) => item.output) : result.output;
  const modules = output
    .filter((item) => item.type === "chunk")
    .flatMap((chunk) => Object.keys(chunk.modules));

  const fontPackages = readFontManifest(rootDirectory)
    .fonts.filter((font) => font.package)
    .map((font) => `${rootDirectory}/node_modules/${font.package}/package.json`);

  return collectBundledPackageVersions(
    [...modules, ...fontPackages],
    report,
    `${rootDirectory}/node_modules`,
  );
}
