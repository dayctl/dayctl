import { writeFile } from "node:fs/promises";
import { MACOS_TARGETS } from "../release/macosArtifacts.mjs";
import { run } from "./process.mjs";

export async function writeLocalBuildConfig(file) {
  await writeFile(
    file,
    JSON.stringify({
      build: { beforeBuildCommand: null },
      bundle: { createUpdaterArtifacts: false, macOS: { signingIdentity: "-" } },
    }),
  );
  return file;
}

export async function buildLocalPackage({ target, config, cwd, env }) {
  const args = ["tauri", "build", "--target", target, "--bundles", "app,dmg"];
  const result = await run("pnpm", [...args, "--config", config, "--", "--locked"], { cwd, env });
  if (result.code !== 0) throw new Error(`Tauri build failed for ${target}.`);
}

export function localBuildStages({ config, cwd, env }) {
  return MACOS_TARGETS.map(({ target, suffix }) => [
    `macOS ${suffix} build`,
    () => buildLocalPackage({ target, config, cwd, env }),
  ]);
}
