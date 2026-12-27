import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { macOSArtifacts, updaterBridge } from "./macosArtifacts.mjs";
import {
  ALL_ARCHITECTURES,
  extractUpdater,
  updaterPublicKey,
  verifyUpdater,
  withTemporaryDirectory,
} from "./verifyMacOSApp.mjs";

export const tauri = fileURLToPath(
  new URL("../../node_modules/@tauri-apps/cli/tauri.js", import.meta.url),
);

const run = (command, args, env = process.env) =>
  execFileSync(command, args, { stdio: ["ignore", "ignore", "inherit"], env });

export function archiveApp(directory, archive) {
  run("tar", ["-czf", archive, "-C", directory, "dayctl.app"], {
    ...process.env,
    COPYFILE_DISABLE: "1",
  });
}

export function signArchive(archive, version, env = process.env) {
  const result = spawnSync(
    process.execPath,
    [tauri, "signer", "sign", "--app-version", version, resolve(archive)],
    {
      env,
      encoding: "utf8",
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  if (result.status !== 0)
    throw new Error(`Updater signing failed: ${result.stderr?.trim().split("\n").at(-1)}`);
}

export async function createBridge({ inputs, output, version, publicKey, env }) {
  const bridge = updaterBridge(version);
  await mkdir(output, { recursive: true });
  const archive = join(output, bridge.archive);

  await withTemporaryDirectory(async (directory) => {
    const apps = [];
    for (const artifact of macOSArtifacts(version)) {
      const source = inputs[artifact.arch];
      const extracted = join(directory, artifact.suffix);
      await mkdir(extracted);
      apps.push(
        await extractUpdater(
          {
            archive: join(source, artifact.archive),
            signature: await readFile(join(source, artifact.signature), "utf8"),
            publicKey,
          },
          extracted,
        ),
      );
    }
    const [first, second] = apps;
    const plist = (app) => readFile(join(app, "Contents/Info.plist"), "utf8");
    if ((await plist(first)) !== (await plist(second)))
      throw new Error("Architecture bundles declare different application metadata.");
    const binary = "Contents/MacOS/dayctl";
    run("lipo", [
      "-create",
      join(first, binary),
      join(second, binary),
      "-output",
      join(first, binary),
    ]);
    run("codesign", ["--force", "--sign", "-", "--options", "runtime", first]);
    archiveApp(join(directory, macOSArtifacts(version)[0].suffix), archive);
  });

  signArchive(archive, version, env);
  const signature = await readFile(join(output, bridge.signature), "utf8");
  await verifyUpdater({ archive, signature, publicKey }, version, ALL_ARCHITECTURES);
  return bridge;
}

async function main() {
  const { ARTIFACTS_DIRECTORY, OUTPUT_DIRECTORY } = process.env;
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  const inputs = Object.fromEntries(
    macOSArtifacts(version).map((item) => [
      item.arch,
      resolve(ARTIFACTS_DIRECTORY, `release-${item.suffix}`),
    ]),
  );
  const bridge = await createBridge({
    inputs,
    output: resolve(OUTPUT_DIRECTORY),
    version,
    publicKey: await updaterPublicKey(),
  });
  console.log(`Created universal updater bridge: ${bridge.archive}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
