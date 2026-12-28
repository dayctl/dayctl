import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { run } from "../ci/process.mjs";
import { archiveApp, signArchive, tauri } from "./bridgeArtifact.mjs";
import { recordArtifacts } from "./collectArtifacts.mjs";
import { cleanEnvironment } from "./credentials.mjs";
import { assertProvenance, writeProvenance } from "./provenance.mjs";
import { readTarGz } from "./tarArchive.mjs";
import { verifyApp, verifyArchitecturePackages, verifyDmg } from "./verifyMacOSApp.mjs";

async function command(root, name, args, env) {
  const result = await run(name, args, { cwd: root, env });
  if (result.code !== 0) throw new Error(`Release build step failed: ${[name, ...args].join(" ")}`);
}

export async function buildResources(root) {
  const env = cleanEnvironment();
  await command(
    root,
    "cargo",
    ["fetch", "--locked", "--manifest-path", "src-tauri/Cargo.toml"],
    env,
  );
  await command(root, "pnpm", ["build"], env);
  await command(root, "pnpm", ["licenses:generate"], env);
}

export async function assertClients(archive, { id, secret }, microsoft) {
  const binary = readTarGz(await readFile(archive)).find(
    (entry) => entry.path === "dayctl.app/Contents/MacOS/dayctl",
  );
  if (!binary?.data.includes(id) || !binary.data.includes(secret))
    throw new Error("Build was configured with another Google OAuth client.");
  if (!binary.data.includes(microsoft))
    throw new Error("Build was configured with another Microsoft client.");
}

export async function compileTarget({ root, artifact, version, google, microsoft, output }) {
  const bundle = join(root, "src-tauri/target", artifact.target, "release/bundle");
  const app = join(bundle, "macos/dayctl.app");
  const dmg = join(bundle, "dmg", artifact.dmg);
  for (const stale of [app, dmg]) await rm(stale, { recursive: true, force: true });
  const config = {
    build: { beforeBuildCommand: null },
    bundle: { createUpdaterArtifacts: false },
  };
  await command(
    root,
    process.execPath,
    [
      tauri,
      "build",
      "--target",
      artifact.target,
      "--bundles",
      "app,dmg",
      "--config",
      JSON.stringify(config),
      "--",
      "--locked",
    ],
    cleanEnvironment({
      GOOGLE_OAUTH_CLIENT_ID: google.id,
      GOOGLE_OAUTH_CLIENT_SECRET: google.secret,
      MICROSOFT_OAUTH_CLIENT_ID: microsoft,
    }),
  );
  await verifyApp(app, version, [artifact.arch]);
  await verifyDmg(dmg, version, [artifact.arch]);
  await copyFile(dmg, join(output, artifact.dmg));
  archiveApp(join(bundle, "macos"), join(output, artifact.archive));
}

async function reusable(directory, label, verify) {
  if (!existsSync(directory)) return false;
  try {
    await verify();
    return true;
  } catch (error) {
    console.log(`Discarded ${label}: ${error.message}`);
    await rm(directory, { recursive: true, force: true });
    return false;
  }
}

export async function buildTarget({
  artifact,
  state,
  version,
  identity,
  ciRuns,
  publicKey,
  google,
  microsoft,
  signing,
  compile,
  download,
  verifyPackages = verifyArchitecturePackages,
}) {
  const signed = join(state, `release-${artifact.suffix}`);
  const compiled = join(state, `compiled-${artifact.suffix}`);
  const unsignedFiles = [artifact.dmg, artifact.archive];
  const signedFiles = [...unsignedFiles, artifact.signature];
  const verifySigned = async () => {
    await assertProvenance(signed, {
      identity: { ...identity, ciRuns },
      target: artifact,
      files: signedFiles,
    });
    await verifyPackages(signed, artifact, version, publicKey);
    await assertClients(join(signed, artifact.archive), google, microsoft);
  };

  if (await reusable(signed, `signed ${artifact.suffix} build`, verifySigned)) return "reused";
  for (const { runId } of ciRuns)
    if (
      (await download(runId, `release-${artifact.suffix}`, signed)) &&
      (await reusable(signed, `${artifact.suffix} build of GitHub run ${runId}`, verifySigned))
    )
      return `GitHub run ${runId}`;

  const isCompiled = await reusable(compiled, `compiled ${artifact.suffix} build`, async () => {
    await assertProvenance(compiled, { identity, target: artifact, files: unsignedFiles });
    await assertClients(join(compiled, artifact.archive), google, microsoft);
  });
  if (!isCompiled) {
    await mkdir(compiled, { recursive: true });
    await compile(artifact, compiled);
    await assertClients(join(compiled, artifact.archive), google, microsoft);
    await writeProvenance(compiled, { identity, target: artifact, files: unsignedFiles });
  }

  await rm(signed, { recursive: true, force: true });
  await mkdir(signed, { recursive: true });
  for (const name of unsignedFiles) await copyFile(join(compiled, name), join(signed, name));
  signArchive(join(signed, artifact.archive), version, signing);
  await recordArtifacts(signed, artifact, { version, identity, publicKey, verifyPackages });
  return isCompiled ? "signed the earlier compilation" : "built";
}
