import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { cargoTools, expectedNode, expectedPnpm, expectedRust } from "./environment.mjs";
import { git, pipelineIdentity } from "./git.mjs";
import { MACOS_TARGETS } from "../release/macosArtifacts.mjs";
import { validationStages } from "./pipeline.mjs";
import { run } from "./process.mjs";

export const RECORD_SCHEMA = 2;
const PROFILES = ["checks", "release-equivalent"];

export function verificationDirectory() {
  return process.env.DAYCTL_STATE_DIR ?? path.join(os.homedir(), ".cache/dayctl/validation");
}

export function requiredStages(root, profile) {
  return [
    "Locked dependencies",
    "Pinned license tools",
    "Environment validation",
    ...validationStages(root, { DAYCTL_ARTIFACTS: "required" }).map(([name]) => name),
    ...(profile === "release-equivalent"
      ? [...MACOS_TARGETS.map(({ suffix }) => `macOS ${suffix} build`), "Artifact verification"]
      : []),
  ];
}

const recordFile = (sha, profile) => path.join(verificationDirectory(), `${sha}-${profile}.json`);

const checksumOf = (body) => createHash("sha256").update(JSON.stringify(body)).digest("hex");

export async function revokeVerification(sha) {
  for (const profile of PROFILES) await rm(recordFile(sha, profile), { force: true });
}

export async function writeVerification(root, sha, profile, { stages, env = process.env }) {
  const missing = requiredStages(root, profile).filter((name) => !stages.includes(name));
  if (missing.length) throw new Error(`Required stages did not pass: ${missing.join(", ")}.`);
  const version = async (command, args) =>
    (await run(command, args, { env, inherit: false })).stdout.trim();
  const body = {
    schema: RECORD_SCHEMA,
    sha,
    tree: await git(root, ["rev-parse", `${sha}^{tree}`]),
    profile,
    successful: true,
    pipelineIdentity: await pipelineIdentity(root, sha),
    stages,
    toolchain: await Promise.all([
      version("node", ["--version"]),
      version("pnpm", ["--version"]),
      version("rustc", ["--version"]),
      version("cargo", ["deny", "--version"]),
      version("cargo", ["about", "--version"]),
    ]),
    platform: os.platform(),
    arch: os.arch(),
    completedAt: new Date().toISOString(),
  };
  await mkdir(verificationDirectory(), { recursive: true });
  const destination = recordFile(sha, profile);
  const temporary = `${destination}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify({ ...body, checksum: checksumOf(body) })}\n`, {
    flag: "wx",
  });
  await rename(temporary, destination);
  return destination;
}

export async function findVerification(root, sha, profiles = PROFILES) {
  const tree = await git(root, ["rev-parse", `${sha}^{tree}`]);
  const identity = await pipelineIdentity(root, sha);
  for (const profile of profiles) {
    let record;
    try {
      record = JSON.parse(await readFile(recordFile(sha, profile), "utf8"));
    } catch {
      continue;
    }
    const { checksum, ...body } = record ?? {};
    const [node, pnpm, rust, deny, about] = body.toolchain ?? [];
    if (
      checksum === checksumOf(body) &&
      body.schema === RECORD_SCHEMA &&
      body.successful === true &&
      body.sha === sha &&
      body.tree === tree &&
      body.profile === profile &&
      body.pipelineIdentity === identity &&
      body.platform === os.platform() &&
      body.arch === os.arch() &&
      node === expectedNode &&
      pnpm === expectedPnpm &&
      rust?.startsWith(expectedRust) &&
      deny?.endsWith(cargoTools["cargo-deny"]) &&
      about?.endsWith(cargoTools["cargo-about"]) &&
      requiredStages(root, profile).every((name) => body.stages?.includes(name))
    )
      return record;
  }
  return null;
}
