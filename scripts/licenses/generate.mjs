import { lstat, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isLicenseAllowed } from "./policy.mjs";
import { readLicenses } from "./report.mjs";
import { licenseOverrides } from "./overrides.mjs";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const rootDirectory = resolve(scriptDirectory, "../..");
const overridesDirectory = join(scriptDirectory, "overrides");
const licensePattern = /^(licen[cs]e|notice|copying|copyright)/i;
const maxLicenseBytes = 4 * 1024 * 1024;
const separator = "=".repeat(80);

function compare(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isWithin(parent, target) {
  const difference = relative(parent, target);
  return difference !== ".." && !difference.startsWith(`..${sep}`) && !isAbsolute(difference);
}

async function assertInside(parent, target) {
  const parentPath = await realpath(parent);
  const targetPath = await realpath(target);

  if (!isWithin(parentPath, targetPath)) {
    throw new Error("License path escapes its allowed directory.");
  }

  return targetPath;
}

function validateFilename(filename) {
  if (
    typeof filename !== "string" ||
    !filename ||
    filename !== basename(filename) ||
    filename.includes("\\") ||
    filename.includes("\u0000")
  ) {
    throw new Error("Invalid license filename.");
  }
}

async function readLicenseFile(directory, filename) {
  validateFilename(filename);
  const filePath = join(directory, filename);
  const metadata = await lstat(filePath);

  if (!metadata.isFile() || metadata.size === 0 || metadata.size > maxLicenseBytes) {
    throw new Error(`Invalid license file: ${filename}`);
  }

  const path = await assertInside(directory, filePath);
  const text = await readFile(path, "utf8");

  if (!text.trim() || text.includes("\u0000")) {
    throw new Error(`Invalid license file: ${filename}`);
  }

  return {
    filename,
    text: text.replace(/\r\n/g, "\n").trimEnd(),
  };
}

async function readPackageLicenses(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!licensePattern.test(entry.name)) continue;
    if (!entry.isFile()) throw new Error(`Invalid license file type: ${entry.name}`);
    files.push(entry.name);
  }

  return Promise.all(files.sort(compare).map((filename) => readLicenseFile(directory, filename)));
}

function hasLicenseText(files) {
  return files.some(
    ({ filename }) =>
      /^(licen[cs]e|copying)/i.test(filename) && !filename.toLowerCase().endsWith(".spdx"),
  );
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
