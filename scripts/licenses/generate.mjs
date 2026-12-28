import { lstat, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isLicenseAllowed } from "./policy.mjs";
import { readLicenses } from "./report.mjs";
import { licenseOverrides } from "./overrides.mjs";
import {
  assertInside,
  hasLicenseText,
  readLicenseFile,
  readPackageLicenses,
} from "./licenseFiles.mjs";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const rootDirectory = resolve(scriptDirectory, "../..");
const overridesDirectory = join(scriptDirectory, "overrides");
const separator = "=".repeat(80);

export function compare(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

export async function collectPackages(
  report,
  bundlePackages,
  {
    modulesDirectory = join(rootDirectory, "node_modules"),
    overridesDirectory: allowedOverridesDirectory = overridesDirectory,
    overrides = licenseOverrides,
  } = {},
) {
  const packages = new Map();
  const discovered = new Set();

  for (const [license, entries] of Object.entries(report)) {
    for (const entry of entries) {
      if (entry.license !== license) throw new Error(`Conflicting license records: ${entry.name}`);
      for (const packagePath of entry.paths) {
        const directory = await assertInside(modulesDirectory, packagePath);
        const metadata = await lstat(directory);

        if (!metadata.isDirectory()) throw new Error(`Invalid package directory: ${entry.name}`);

        const manifestCandidate = join(directory, "package.json");
        const manifestStat = await lstat(manifestCandidate);

        if (!manifestStat.isFile() || manifestStat.size === 0 || manifestStat.size > 1024 * 1024) {
          throw new Error(`Invalid package manifest: ${entry.name}`);
        }
        const manifestPath = await assertInside(directory, manifestCandidate);

        let manifest;
        try {
          manifest = JSON.parse(await readFile(manifestPath, "utf8"));
        } catch {
          throw new Error(`Invalid package manifest: ${entry.name}`);
        }

        if (
          manifest.name !== entry.name ||
          !entry.versions.includes(manifest.version) ||
          manifest.license !== license
        ) {
          throw new Error(`Package metadata mismatch: ${entry.name}`);
        }

        const key = `${manifest.name}@${manifest.version}`;
        if (!bundlePackages.has(key)) continue;
        if (!isLicenseAllowed(manifest.name, license, true, manifest.version)) {
          throw new Error(`Unapproved bundled license: ${key} (${license})`);
        }

        discovered.add(key);
        const override = overrides.get(key);
        let overrideFiles = [];

        if (override) {
          if (override.license !== license) throw new Error(`License override mismatch: ${key}`);
          const overrideDirectory = await assertInside(
            allowedOverridesDirectory,
            join(allowedOverridesDirectory, override.directory),
          );
          overrideFiles = await Promise.all(
            override.files.map((filename) => readLicenseFile(overrideDirectory, filename)),
          );
        }

        const files = [...(await readPackageLicenses(directory)), ...overrideFiles].sort(
          (left, right) => compare(left.filename, right.filename) || compare(left.text, right.text),
        );

        if (!hasLicenseText(files)) throw new Error(`Missing license text: ${key}`);

        const uniqueFiles = [
          ...new Map(files.map((file) => [JSON.stringify(file), file])).values(),
        ];
        const record = {
          name: manifest.name,
          version: manifest.version,
          license,
          files: uniqueFiles,
        };
        const previous = packages.get(key);

        if (previous && JSON.stringify(previous) !== JSON.stringify(record)) {
          throw new Error(`Conflicting license records: ${key}`);
        }

        packages.set(key, record);
      }
    }
  }

  for (const key of bundlePackages) {
    if (!discovered.has(key))
      throw new Error(`Missing package metadata for bundled dependency: ${key}`);
  }

  return [...packages.values()].sort(
    (left, right) => compare(left.name, right.name) || compare(left.version, right.version),
  );
}

export function renderNotices(packages) {
  const sections = [
    "dayctl - Third-party JavaScript licenses",
    "",
    "This document contains license notices for JavaScript packages included in the",
    "production frontend bundle.",
    "",
    `Package versions: ${packages.length}`,
  ];

  for (const pkg of packages) {
    sections.push(
      "",
      separator,
      `${pkg.name}@${pkg.version}`,
      `Declared license: ${pkg.license}`,
      separator,
    );

    for (const file of pkg.files) {
      sections.push("", `--- ${file.filename} ---`, "", file.text);
    }
  }

  return `${sections.join("\n")}\n`;
}

export async function writeNodeNotices(outputPath, bundlePackages, report = readLicenses(false)) {
  const packages = await collectPackages(report, bundlePackages);
  const notices = renderNotices(packages);
  await writeFile(outputPath, notices, { encoding: "utf8", flag: "wx" });
  return packages.length;
}
