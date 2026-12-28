import { readFile, lstat, realpath, readdir } from "fs/promises";
import { relative, sep, isAbsolute, basename, join } from "path/posix";
import { compare } from "./generate.mjs";

const licensePattern = /^(licen[cs]e|notice|copying|copyright)/i;
const maxLicenseBytes = 4 * 1024 * 1024;

export function isWithin(parent, target) {
  const difference = relative(parent, target);
  return difference !== ".." && !difference.startsWith(`..${sep}`) && !isAbsolute(difference);
}

export async function assertInside(parent, target) {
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

export async function readLicenseFile(directory, filename) {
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

export async function readPackageLicenses(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!licensePattern.test(entry.name)) continue;
    if (!entry.isFile()) throw new Error(`Invalid license file type: ${entry.name}`);
    files.push(entry.name);
  }

  return Promise.all(files.sort(compare).map((filename) => readLicenseFile(directory, filename)));
}

export function hasLicenseText(files) {
  return files.some(
    ({ filename }) =>
      /^(licen[cs]e|copying)/i.test(filename) && !filename.toLowerCase().endsWith(".spdx"),
  );
}
