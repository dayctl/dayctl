import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createBridge, tauri } from "./bridgeArtifact.mjs";
import {
  currentRelease,
  findRelease,
  output as read,
  requireSuccessfulCi,
  requireTaggedCheckout,
  run,
} from "./common.mjs";
import { macOSArtifacts, releaseAssetNames, UPDATER_METADATA } from "./macosArtifacts.mjs";
import { releaseSecrets } from "./secrets.mjs";
import { createSplitUpdaterMetadata } from "./splitUpdaterMetadata.mjs";
import { verifyRelease } from "./verify-release.mjs";
import { updaterPublicKey } from "./verifyMacOSApp.mjs";

const release = currentRelease();
const { version, tag, repository, notes } = release;
requireTaggedCheckout(tag);
requireSuccessfulCi(read("git", ["rev-parse", "HEAD"]));
const existing = findRelease(tag);
if (existing && !existing.isDraft) throw new Error(`${tag} is already published.`);

const { clean, signing, oauth } = releaseSecrets();
const publicKey = await updaterPublicKey();
const output = join("src-tauri/target/release-assets", tag);
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

run("pnpm", ["build"], clean);
run("pnpm", ["licenses:generate"], clean);

const signatures = {};
const inputs = {};
for (const artifact of macOSArtifacts(version)) {
  const bundle = join("src-tauri/target", artifact.target, "release/bundle");
  rmSync(bundle, { recursive: true, force: true });
  const config = JSON.stringify({ build: { beforeBuildCommand: null } });
  run(
    process.execPath,
    [
      tauri,
      "build",
      "--target",
      artifact.target,
      "--bundles",
      "app,dmg",
      "--config",
      config,
    ].concat(["--", "--locked"]),
    { ...clean, ...signing, ...oauth },
  );
  const built = {
    [artifact.dmg]: join(bundle, "dmg", artifact.dmg),
    [artifact.archive]: join(bundle, "macos/dayctl.app.tar.gz"),
    [artifact.signature]: join(bundle, "macos/dayctl.app.tar.gz.sig"),
  };
  for (const [name, source] of Object.entries(built)) copyFileSync(source, join(output, name));
  signatures[artifact.arch] = readFileSync(join(output, artifact.signature), "utf8");
  inputs[artifact.arch] = output;
}

const env = { ...clean, ...signing };
const bridge = await createBridge({ inputs, output, version, publicKey, env });
signatures.universal = readFileSync(join(output, bridge.signature), "utf8");
const metadata = createSplitUpdaterMetadata({ repository, tag, version, notes, signatures });
writeFileSync(join(output, UPDATER_METADATA), `${JSON.stringify(metadata, null, 2)}\n`);
await verifyRelease(output, { ...release, publicKey });

const notesFile = join("src-tauri/target/release-assets", `${tag}.md`);
writeFileSync(notesFile, notes);
const files = releaseAssetNames(version).map((name) => join(output, name));
if (existing) {
  run("gh", ["release", "edit", tag, "--notes-file", notesFile]);
  run("gh", ["release", "upload", tag, "--clobber", ...files]);
} else {
  const options = ["--draft", "--verify-tag", "--title", `dayctl ${tag}`];
  run("gh", ["release", "create", tag, ...options, "--notes-file", notesFile, ...files]);
}
console.log(`Draft ${tag} is uploaded. Test it, then: pnpm release:publish`);
