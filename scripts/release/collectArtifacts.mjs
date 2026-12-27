import { appendFile, copyFile, mkdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { runIdentity, writeProvenance } from "./provenance.mjs";
import { updaterPublicKey, verifyArchitecturePackages } from "./verifyMacOSApp.mjs";

export async function recordArtifacts(
  output,
  artifact,
  { version, identity, publicKey, verifyPackages = verifyArchitecturePackages },
) {
  await verifyPackages(output, artifact, version, publicKey);
  const files = [artifact.dmg, artifact.archive, artifact.signature];
  await writeProvenance(output, { identity, target: artifact, files });
}

export async function collectArtifacts({ bundle, output, target, version, identity, publicKey }) {
  const artifact = macOSArtifacts(version).find((item) => item.target === target);
  if (!artifact) throw new Error(`Unsupported release target: ${target}`);
  await mkdir(output, { recursive: true });
  const sources = {
    [artifact.dmg]: join(bundle, "dmg", artifact.dmg),
    [artifact.archive]: join(bundle, "macos/dayctl.app.tar.gz"),
    [artifact.signature]: join(bundle, "macos/dayctl.app.tar.gz.sig"),
  };
  for (const [name, source] of Object.entries(sources)) await copyFile(source, join(output, name));
  await recordArtifacts(output, artifact, { version, identity, publicKey });
  const binary = await stat(join(bundle, "macos/dayctl.app/Contents/MacOS/dayctl"));
  const rows = [["executable", binary.size]];
  for (const name of [artifact.dmg, artifact.archive])
    rows.push([name, (await stat(join(output, name))).size]);
  return rows;
}

async function main() {
  const { TARGET, OUTPUT_DIRECTORY, GITHUB_STEP_SUMMARY } = process.env;
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  const rows = await collectArtifacts({
    bundle: resolve("src-tauri/target", TARGET, "release/bundle"),
    output: resolve(OUTPUT_DIRECTORY),
    target: TARGET,
    version,
    identity: runIdentity(),
    publicKey: await updaterPublicKey(),
  });
  const table = `### ${TARGET}\n\n| File | Bytes |\n| --- | ---: |\n${rows.map(([name, size]) => `| ${name} | ${size} |`).join("\n")}\n`;
  console.log(table);
  if (GITHUB_STEP_SUMMARY) await appendFile(GITHUB_STEP_SUMMARY, table);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
