import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "./cli.mjs";
import { expectedNode, expectedPnpm, expectedRust } from "./environment.mjs";
import { git, pipelineIdentity } from "./git.mjs";
import { parseRefUpdates, verifyPushedRefs } from "./hook.mjs";
import { withWorktree } from "./workspace.mjs";
import { runStageSequence } from "./pipeline.mjs";
const fixtures = new Set();
const stateDir = process.env.DAYCTL_STATE_DIR;
const sourceRoot = process.cwd();
const identityFiles = [
  "package.json",
  "pnpm-lock.yaml",
  "rust-toolchain.toml",
  ".node-version",
  ".githooks/pre-push",
  ".github/workflows/ci.yml",
  ".github/workflows/release.yml",
  ".github/workflows/homebrew.yml",
  ".github/actions/setup/action.yml",
  ".github/actions/rust/action.yml",
  "scripts/ci/cache.mjs",
  "scripts/ci/tools.mjs",
  "scripts/ci/aggregate.mjs",
  "vite.config.ts",
  "scripts/ci/cli.mjs",
  "scripts/ci/pipeline.mjs",
  "scripts/ci/migrations.mjs",
  "scripts/ci/environment.mjs",
  "scripts/ci/process.mjs",
  "scripts/ci/git.mjs",
  "scripts/ci/workspace.mjs",
  "scripts/ci/artifacts.mjs",
  "scripts/ci/verification.mjs",
  "scripts/ci/release.mjs",
  "scripts/ci/validate-tag.mjs",
  "scripts/ci/require-ci.mjs",
  "scripts/ci/commands.mjs",
  "scripts/ci/lock.mjs",
  "scripts/ci/preflight.mjs",
  "scripts/ci/hook.mjs",
  "scripts/ci/release-tag.mjs",
  "playwright.config.ts",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "src-tauri/build.rs",
  "src-tauri/tauri.conf.json",
  "scripts/licenses/generate-all.mjs",
  "scripts/licenses/generate-node.mjs",
  "scripts/licenses/check.mjs",
  "scripts/release/prepare.mjs",
  "scripts/release/validate-release.mjs",
  "scripts/release/verify-release.mjs",
  "scripts/release/updaterSignature.mjs",
];
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "dayctl-ci-test-"));
  fixtures.add(root);
  for (const file of identityFiles) {
    const destination = path.join(root, file);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, await readFile(path.join(sourceRoot, file)));
  }
  await git(root, ["init", "-q"], true);
  await git(root, ["config", "user.name", "CI fixture"], true);
  await git(root, ["config", "user.email", "ci@example.invalid"], true);
  await git(root, ["add", "."], true);
  await git(root, ["commit", "-qm", "fixture"], true);
  return { root, sha: await git(root, ["rev-parse", "HEAD"]) };
}
afterEach(async () => {
  if (stateDir === undefined) delete process.env.DAYCTL_STATE_DIR;
  else process.env.DAYCTL_STATE_DIR = stateDir;
  await Promise.all(
    [...fixtures].map((directory) => rm(directory, { recursive: true, force: true })),
  );
  fixtures.clear();
  vi.restoreAllMocks();
});
describe("deployment CLI", () => {
  it("rejects unknown and incomplete commands without side effects", async () => {
    await expect(main(["deploy"])).rejects.toThrow("Invalid command");
    await expect(main(["release", "new"])).rejects.toThrow("Invalid command");
    await expect(main(["check", "extra"])).rejects.toThrow("Invalid command");
  });
  it("halts ordered validation when required prerequisite fails", async () => {
    const seen = [];
    const stages = [
      [
        "dependencies",
        async () => {
          seen.push("dependencies");
        },
      ],
      [
        "licenses",
        async () => {
          seen.push("licenses");
          throw new Error("missing license source");
        },
      ],
      [
        "rust",
        async () => {
          seen.push("rust");
        },
      ],
    ];
    await expect(runStageSequence(stages, async (_name, action) => action())).rejects.toThrow(
      "missing license source",
    );
    expect(seen).toEqual(["dependencies", "licenses"]);
  });
});
describe("pre-push verification", () => {
  it("parses multiple branch, annotated-tag and deletion updates", () => {
    const sha = "a".repeat(40);
    const zero = "0".repeat(40);
    expect(
      parseRefUpdates(
        `refs/heads/feature ${sha} refs/heads/feature ${zero}\nrefs/tags/v1.0.0 ${sha} refs/tags/v1.0.0 ${zero}\nrefs/heads/old ${zero} refs/heads/old ${sha}`,
      ),
    ).toHaveLength(3);
  });
  it("accepts exact successful records and rejects stale or missing records", async () => {
    const { root, sha } = await fixture();
    const directory = path.join(root, "state");
    process.env.DAYCTL_STATE_DIR = directory;
    await mkdir(directory);
    const identity = await pipelineIdentity(root, sha);
    const record = {
      sha,
      profile: "checks",
      successful: true,
      pipelineIdentity: identity,
      toolchain: [
        expectedNode,
        expectedPnpm,
        expectedRust,
        "cargo-deny 0.20.2",
        "cargo-about 0.9.3",
      ],
    };
    await writeFile(path.join(directory, `${sha}-checks-test.json`), JSON.stringify(record));
    await expect(
      verifyPushedRefs(root, [
        {
          localRef: "refs/heads/main",
          localSha: sha,
          remoteRef: "refs/heads/main",
          remoteSha: "0".repeat(40),
        },
      ]),
    ).resolves.toBeUndefined();
    await rm(directory, { recursive: true, force: true });
    await expect(
      verifyPushedRefs(root, [
        {
          localRef: "refs/heads/main",
          localSha: sha,
          remoteRef: "refs/heads/main",
          remoteSha: "0".repeat(40),
        },
      ]),
    ).rejects.toThrow("No current successful preflight record");
  });

  it("requires release-equivalent validation for release tags", async () => {
    const { root, sha } = await fixture();
    const directory = path.join(root, "state");
    process.env.DAYCTL_STATE_DIR = directory;
    await mkdir(directory);
    const record = {
      sha,
      profile: "checks",
      successful: true,
      pipelineIdentity: await pipelineIdentity(root, sha),
      toolchain: [
        expectedNode,
        expectedPnpm,
        expectedRust,
        "cargo-deny 0.20.2",
        "cargo-about 0.9.3",
      ],
    };
    await writeFile(path.join(directory, `${sha}-checks-test.json`), JSON.stringify(record));
    await expect(
      verifyPushedRefs(root, [
        {
          localRef: "refs/tags/v1.0.0",
          localSha: sha,
          remoteRef: "refs/tags/v1.0.0",
          remoteSha: "0".repeat(40),
        },
      ]),
    ).rejects.toThrow("release-equivalent required");
  });

  it("allows branch deletion and refuses release tag deletion and replacement", async () => {
    const { root, sha } = await fixture();
    const zero = "0".repeat(40);
    await expect(
      verifyPushedRefs(root, [
        { localRef: "refs/heads/old", localSha: zero, remoteRef: "refs/heads/old", remoteSha: sha },
      ]),
    ).resolves.toBeUndefined();
    await expect(
      verifyPushedRefs(root, [
        {
          localRef: "refs/tags/v1.0.0",
          localSha: zero,
          remoteRef: "refs/tags/v1.0.0",
          remoteSha: sha,
        },
      ]),
    ).rejects.toThrow("Release tag deletion rejected");
    await expect(
      verifyPushedRefs(root, [
        {
          localRef: "refs/tags/v1.0.0",
          localSha: sha,
          remoteRef: "refs/tags/v1.0.0",
          remoteSha: "b".repeat(40),
        },
      ]),
    ).rejects.toThrow("Tag replacement rejected");
  });
});
describe("isolated checkout cleanup", () => {
  it("removes detached worktree and temp directory after failure", async () => {
    const { root, sha } = await fixture();
    let checkout = "";
    await expect(
      withWorktree(root, sha, async ({ worktree }) => {
        checkout = worktree;
        expect(await git(worktree, ["rev-parse", "HEAD"])).toBe(sha);
        throw new Error("injected failure");
      }),
    ).rejects.toThrow("injected failure");
    expect(await git(root, ["worktree", "list", "--porcelain"])).not.toContain(checkout);
    await expect(readFile(checkout)).rejects.toThrow();
  });
});
