import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { archiveApp, createBridge } from "./bridgeArtifact.mjs";
import { run } from "./common.mjs";
import { withoutLocalPaths } from "./environment.mjs";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import { verifyPackages } from "./verifyMacOSApp.mjs";

const TAURI_CONFIG = JSON.stringify({
  build: { beforeBuildCommand: null },
  bundle: { createUpdaterArtifacts: false },
});

const timed = (label, action) => {
  const start = performance.now();
  action();
  console.log(`${label}: ${Math.round((performance.now() - start) / 1000)}s`);
};

function requireEmbedded(binary, oauth) {
  const bytes = readFileSync(binary);
  for (const [name, value] of Object.entries(oauth))
    if (value && !bytes.includes(value)) throw new Error(`The build does not contain ${name}.`);
  if (bytes.includes(homedir())) throw new Error("The build contains local paths.");
}

export function checkSource({ source, commit, clean }) {
  rmSync(source, { recursive: true, force: true });
  run("git", ["worktree", "add", "--force", "--detach", source, commit]);
  const options = { cwd: source, env: clean };
  run("pnpm", ["install", "--frozen-lockfile"], options);
  timed("Rust checks, frontend and licenses", () => run("pnpm", ["check:rust"], options));
  timed("WebKit checks", () => run("pnpm", ["check:webkit"], options));
}

export async function packageApp({ source, target, directory, version, clean, oauth }) {
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const env = withoutLocalPaths({ ...clean, ...oauth });
  for (const artifact of macOSArtifacts(version)) {
    const built = join(target, artifact.target, "release");
    const bundle = join(built, "bundle");
    rmSync(bundle, { recursive: true, force: true });
    const args = ["--target", artifact.target, "--bundles", "app,dmg", "--config", TAURI_CONFIG];
    timed(`${artifact.arch} package`, () =>
      run("pnpm", ["tauri", "build", ...args, "--", "--locked"], { cwd: source, env }),
    );
    requireEmbedded(join(bundle, "macos/dayctl.app/Contents/MacOS/dayctl"), oauth);
    copyFileSync(join(bundle, "dmg", artifact.dmg), join(directory, artifact.dmg));
    archiveApp(join(bundle, "macos"), join(directory, artifact.archive));
  }
  await createBridge(directory, version);
  await verifyPackages(directory, version);
}
