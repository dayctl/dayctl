import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyBundle } from "../ci/artifacts.mjs";
import { validateResourceDirectory } from "../licenses/resources.mjs";
import { MACOS_TARGETS, macOSArtifacts, updaterBridge } from "./macosArtifacts.mjs";
import { readTarGz, writeEntries } from "./tarArchive.mjs";

const MAX_PACKAGE_BYTES = 200 * 1024 * 1024;

export async function withTemporaryDirectory(callback) {
  const directory = await mkdtemp(join(tmpdir(), "dayctl-release-"));
  try {
    return await callback(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function readBounded(file) {
  if ((await stat(file)).size > MAX_PACKAGE_BYTES)
    throw new Error("Release package exceeds the safe verification size.");
  return readFile(file);
}

export async function verifyApp(app, version, architectures) {
  for (const part of ["", "Contents", "Contents/MacOS"])
    if (!(await lstat(join(app, part))).isDirectory())
      throw new Error("Application bundle layout is invalid.");
  const executables = await readdir(join(app, "Contents/MacOS"));
  const binary = join(app, "Contents/MacOS/dayctl");
  if (executables.join() !== "dayctl" || !(await lstat(binary)).isFile())
    throw new Error("Application executable is missing, ambiguous or not a regular file.");
  await validateResourceDirectory(join(app, "Contents/Resources/licenses"));
  await verifyBundle(app, version, architectures);
  return createHash("sha256")
    .update(await readFile(binary))
    .digest("hex");
}

export async function extractArchive(archive, directory) {
  await writeEntries(readTarGz(await readBounded(archive)), directory);
  return join(directory, "dayctl.app");
}

const verifyArchive = (archive, version, architectures) =>
  withTemporaryDirectory(async (directory) =>
    verifyApp(await extractArchive(archive, directory), version, architectures),
  );

async function verifyDmg(dmg, version, architectures) {
  await readBounded(dmg);
  execFileSync("hdiutil", ["verify", dmg], { stdio: "ignore" });
  return withTemporaryDirectory(async (directory) => {
    const mount = join(directory, "mount");
    await mkdir(mount);
    execFileSync("hdiutil", ["attach", "-readonly", "-nobrowse", "-mountpoint", mount, dmg]);
    try {
      return await verifyApp(join(mount, "dayctl.app"), version, architectures);
    } finally {
      execFileSync("hdiutil", ["detach", mount, "-quiet"]);
    }
  });
}

export async function verifyPackages(directory, version) {
  for (const artifact of macOSArtifacts(version)) {
    const fromArchive = await verifyArchive(join(directory, artifact.archive), version, [
      artifact.arch,
    ]);
    const fromDmg = await verifyDmg(join(directory, artifact.dmg), version, [artifact.arch]);
    if (fromArchive !== fromDmg)
      throw new Error(`DMG and updater executables differ for ${artifact.arch}.`);
  }
  await verifyArchive(
    join(directory, updaterBridge(version).archive),
    version,
    MACOS_TARGETS.map((target) => target.arch),
  );
}
