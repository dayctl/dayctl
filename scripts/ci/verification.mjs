import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipelineIdentity } from "./git.mjs";
import { run } from "./process.mjs";

export function verificationDirectory() {
  return process.env.DAYCTL_STATE_DIR ?? path.join(os.homedir(), ".cache/dayctl/validation");
}

export async function writeVerification(root, sha, profile) {
  const [identity, node, pnpm, rust, deny, about] = await Promise.all([
    pipelineIdentity(root, sha),
    run("node", ["--version"], { inherit: false }),
    run("pnpm", ["--version"], { inherit: false }),
    run("rustc", ["--version"], { inherit: false }),
    run("cargo", ["deny", "--version"], { inherit: false }),
    run("cargo", ["about", "--version"], { inherit: false }),
  ]);
  const record = {
    sha,
    profile,
    successful: true,
    pipelineIdentity: identity,
    toolchain: [
      node.stdout.trim(),
      pnpm.stdout.trim(),
      rust.stdout.trim(),
      deny.stdout.trim(),
      about.stdout.trim(),
    ],
    completedAt: new Date().toISOString(),
  };
  const directory = verificationDirectory();
  await mkdir(directory, { recursive: true });
  const digest = createHash("sha256").update(`${sha}:${profile}`).digest("hex").slice(0, 12);
  const destination = path.join(directory, `${sha}-${profile}-${digest}.json`);
  const temporary = `${destination}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
  await import("node:fs/promises").then(({ rename }) => rename(temporary, destination));
  return destination;
}
