import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { cargoTools } from "./environment.mjs";
import { run } from "./process.mjs";

const features = { "cargo-about": ["--features", "cli"] };

async function digest(file) {
  const bytes = await readFile(file).catch(() => null);
  return bytes && createHash("sha256").update(bytes).digest("hex");
}

export async function ensureCargoTools(env = process.env, { cwd, exec = run } = {}) {
  const home = env.CARGO_HOME ?? path.join(env.HOME ?? os.homedir(), ".cargo");
  const manifest = path.join(home, "yellowey-tools.json");
  const recorded = await readFile(manifest, "utf8")
    .then(JSON.parse)
    .catch(() => ({}));
  const installEnv = { ...env };
  delete installEnv.CARGO_TARGET_DIR;

  for (const [name, version] of Object.entries(cargoTools)) {
    const binary = path.join(home, "bin", name);
    const actual = await digest(binary);
    if (actual && recorded[name]?.version === version && recorded[name].sha256 === actual) {
      const reported = await exec(binary, ["--version"], { env, inherit: false });
      if (reported.code === 0 && reported.stdout.trim().endsWith(` ${version}`)) {
        console.log(`Reusing verified ${name} ${version}.`);
        continue;
      }
    }
    const result = await exec(
      "cargo",
      [
        "install",
        name,
        "--version",
        version,
        ...(features[name] ?? []),
        "--locked",
        "--force",
        "--root",
        home,
      ],
      { cwd, env: installEnv },
    );
    const installed = result.code === 0 ? await digest(binary) : null;
    if (!installed) throw new Error(`Installing pinned ${name} ${version} failed.`);
    recorded[name] = { version, sha256: installed };
    await mkdir(home, { recursive: true });
    await writeFile(manifest, `${JSON.stringify(recorded, null, 2)}\n`);
  }
}
