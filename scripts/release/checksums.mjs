import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { builtAssetNames } from "./macosArtifacts.mjs";

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

export const checksumsOf = (directory, version) =>
  builtAssetNames(version)
    .map((name) => `${sha256(join(directory, name))}  ${name}`)
    .join("\n");

export function parseChecksums(text, version) {
  const entries = (text ?? "")
    .trim()
    .split("\n")
    .map((line) => /^([0-9a-f]{64}) {2}(\S+)$/.exec(line) ?? []);
  const names = entries.map(([, , name]) => name);
  if (names.join() !== builtAssetNames(version).join())
    throw new Error("The checksums do not list exactly the built files of this release.");
  return new Map(entries.map(([, digest, name]) => [name, digest]));
}

export function requireChecksums(directory, version, checksums) {
  parseChecksums(checksums, version);
  if (checksumsOf(directory, version) !== checksums.trim())
    throw new Error("The files differ from the ones that were built for this release.");
}

export function recordBuild(record, { commit, checksums }) {
  writeFileSync(record, `${JSON.stringify({ commit, checksums }, null, 2)}\n`);
}

export function recordedBuild(record, { commit, directory, version }) {
  if (!existsSync(record)) return undefined;
  try {
    const build = JSON.parse(readFileSync(record, "utf8"));
    if (build.commit !== commit) return undefined;
    requireChecksums(directory, version, build.checksums);
    return build.checksums;
  } catch {
    return undefined;
  }
}
