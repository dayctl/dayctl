import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const provenanceName = (suffix) => `provenance-${suffix}.json`;

export async function fileFacts(file) {
  const metadata = await lstat(file);
  if (!metadata.isFile() || metadata.size === 0)
    throw new Error("Release file is empty or not a regular file.");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return { size: metadata.size, sha256: hash.digest("hex") };
}

export function runIdentity(env = process.env) {
  const identity = {
    origin: "github",
    repository: env.GITHUB_REPOSITORY,
    sha: env.GITHUB_SHA,
    tag: env.RELEASE_TAG,
    runId: env.GITHUB_RUN_ID,
    runAttempt: Number(env.GITHUB_RUN_ATTEMPT),
  };
  if (Object.values(identity).some((value) => !value))
    throw new Error("Missing release run identity.");
  return identity;
}

export async function writeProvenance(directory, { identity, target, files }) {
  const record = { ...identity, target: target.target, files: {} };
  for (const name of files) record.files[name] = await fileFacts(join(directory, name));
  await writeFile(
    join(directory, provenanceName(target.suffix)),
    `${JSON.stringify(record, null, 2)}\n`,
    { flag: "wx" },
  );
  return record;
}

function assertOrigin(record, identity) {
  const origin = record.origin ?? "github";
  if (origin === "local") {
    const claimsRun = "runId" in record || "runAttempt" in record;
    if (identity.origin !== "local" || claimsRun || record.builder !== identity.builder)
      throw new Error("Build provenance mismatch: local toolchain or origin.");
    return;
  }
  const accepted = identity.origin === "local" ? (identity.ciRuns ?? []) : [identity];
  const source = accepted.find((item) => item.runId && item.runId === record.runId);
  if (origin !== "github" || !source)
    throw new Error("Build provenance mismatch: workflow run or origin.");
  if (!(record.runAttempt >= 1 && record.runAttempt <= source.runAttempt))
    throw new Error("Build provenance mismatch: attempt.");
}

export async function assertProvenance(directory, { identity, target, files }) {
  const manifest = provenanceName(target.suffix);
  const present = (await readdir(directory)).sort();
  if (present.join() !== [...files, manifest].sort().join())
    throw new Error(`Unexpected or missing build files for ${target.target}.`);
  const record = JSON.parse(await readFile(join(directory, manifest), "utf8"));
  for (const key of ["repository", "sha", "tag"])
    if (record[key] !== identity[key]) throw new Error(`Build provenance mismatch: ${key}.`);
  if (record.target !== target.target) throw new Error("Build provenance mismatch: target.");
  assertOrigin(record, identity);
  for (const name of files) {
    const actual = await fileFacts(join(directory, name));
    const expected = record.files?.[name];
    if (actual.size !== expected?.size || actual.sha256 !== expected.sha256)
      throw new Error(`Build file changed after it was recorded: ${name}`);
  }
  return record;
}
