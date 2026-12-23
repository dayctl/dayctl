import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "./cli.mjs";
import { expectedNode, expectedPnpm, expectedRust } from "./environment.mjs";
import { git } from "./git.mjs";
import { parseRefUpdates, verifyPushedRefs } from "./hook.mjs";
import { withWorktree } from "./workspace.mjs";
import { runStageSequence } from "./pipeline.mjs";
import {
  findVerification,
  requiredStages,
  revokeVerification,
  writeVerification,
} from "./verification.mjs";
const fixtures = new Set();
const stateDir = process.env.DAYCTL_STATE_DIR;
const sourceRoot = process.cwd();
async function commit(root, message) {
  await git(root, ["add", "."], true);
  await git(root, ["commit", "-qm", message], true);
  return git(root, ["rev-parse", "HEAD"]);
}

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "dayctl-ci-test-"));
  fixtures.add(root);
  await mkdir(path.join(root, "scripts"));
  await writeFile(path.join(root, "scripts/stage.mjs"), "export const stage = 1;\n");
  await writeFile(path.join(root, ".gitignore"), "state/\n");
  await git(root, ["init", "-q", "-b", "main"], true);
  await git(root, ["config", "user.name", "CI fixture"], true);
  await git(root, ["config", "user.email", "ci@example.invalid"], true);
  process.env.DAYCTL_STATE_DIR = path.join(root, "state");
  return { root, sha: await commit(root, "fixture") };
}

const tools = {
  node: expectedNode,
  pnpm: expectedPnpm,
  rustc: `${expectedRust} (fixture)`,
  deny: "cargo-deny 0.20.2",
  about: "cargo-about 0.9.3",
};

async function fakeToolchain(root) {
  const bin = path.join(root, "state/bin");
  await mkdir(bin, { recursive: true });
  for (const name of ["node", "pnpm", "rustc"])
    await writeFile(path.join(bin, name), `#!/bin/sh\necho "${tools[name]}"\n`, { mode: 0o755 });
  await writeFile(
    path.join(bin, "cargo"),
    `#!/bin/sh\nif [ "$1" = deny ]; then echo "${tools.deny}"; else echo "${tools.about}"; fi\n`,
    { mode: 0o755 },
  );
  return { ...process.env, PATH: `${bin}:${process.env.PATH}` };
}

async function record(root, sha, profile = "checks", stages = requiredStages(root, profile)) {
  return writeVerification(root, sha, profile, { stages, env: await fakeToolchain(root) });
}

const zero = "0".repeat(40);
const branch = (sha, ref = "refs/heads/main") => ({
  localRef: ref,
  localSha: sha,
  remoteRef: ref,
  remoteSha: zero,
});
const rejected = "No current successful preflight record";

afterEach(async () => {
  if (stateDir === undefined) delete process.env.DAYCTL_STATE_DIR;
  else process.env.DAYCTL_STATE_DIR = stateDir;
  await Promise.all(
    [...fixtures].map((directory) =>
      rm(directory, { recursive: true, force: true, maxRetries: 5 }),
    ),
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
  it("accepts an exact record and rejects a new commit, a missing or a revoked record", async () => {
    const { root, sha } = await fixture();
    await expect(verifyPushedRefs(root, [branch(sha)])).rejects.toThrow(rejected);
    await record(root, sha);
    await expect(verifyPushedRefs(root, [branch(sha)])).resolves.toBeUndefined();
    await writeFile(path.join(root, "scripts/stage.mjs"), "export const stage = 2;\n");
    const next = await commit(root, "change");
    await expect(verifyPushedRefs(root, [branch(next)])).rejects.toThrow(rejected);
    await record(root, sha, "release-equivalent");
    await revokeVerification(sha);
    await expect(verifyPushedRefs(root, [branch(sha)])).rejects.toThrow(rejected);
  });

  it("refuses to write a record for an incomplete run", async () => {
    const { root, sha } = await fixture();
    const stages = requiredStages(root, "checks").filter((name) => name !== "Rust tests");
    await expect(record(root, sha, "checks", stages)).rejects.toThrow("Rust tests");
    await expect(verifyPushedRefs(root, [branch(sha)])).rejects.toThrow(rejected);
  });

  it.each([
    ["edited", (text) => text.replace('"successful":true', '"successful":false')],
    ["restaged", (text) => text.replace('"Rust tests",', "")],
    ["truncated", (text) => text.slice(0, 40)],
    ["empty", () => "null"],
  ])("rejects a %s record", async (_name, corrupt) => {
    const { root, sha } = await fixture();
    const file = await record(root, sha);
    await writeFile(file, corrupt(await readFile(file, "utf8")));
    await expect(findVerification(root, sha)).resolves.toBeNull();
  });

  it("blocks a multi-ref push when any ref is unverified, and accepts annotated tags", async () => {
    const { root, sha } = await fixture();
    await record(root, sha);
    await git(root, ["tag", "-a", "note", "-m", "note"], true);
    const tag = await git(root, ["rev-parse", "note"]);
    await expect(
      verifyPushedRefs(root, [branch(sha), branch(tag, "refs/tags/note")]),
    ).resolves.toBeUndefined();
    await writeFile(path.join(root, "scripts/stage.mjs"), "export const stage = 3;\n");
    const next = await commit(root, "change");
    await expect(
      verifyPushedRefs(root, [branch(sha), branch(next, "refs/heads/other")]),
    ).rejects.toThrow(rejected);
  });

  it("requires release-equivalent validation for release tags", async () => {
    const { root, sha } = await fixture();
    await record(root, sha);
    const update = branch(sha, "refs/tags/v1.0.0");
    await expect(verifyPushedRefs(root, [update])).rejects.toThrow("release-equivalent required");
    await record(root, sha, "release-equivalent");
    await expect(verifyPushedRefs(root, [update])).resolves.toBeUndefined();
  });

  it("enforces the gate through git push to a local remote", async () => {
    const { root, sha } = await fixture();
    const remote = path.join(root, "state/remote.git");
    await git(root, ["init", "-q", "--bare", remote]);
    const hooks = path.join(root, "state/hooks");
    await mkdir(hooks, { recursive: true });
    await writeFile(
      path.join(hooks, "pre-push"),
      `#!/bin/sh\nexec "${process.execPath}" "${path.join(sourceRoot, "scripts/ci/cli.mjs")}" hook-check\n`,
      { mode: 0o755 },
    );
    await git(root, ["config", "core.hooksPath", hooks]);
    await expect(git(root, ["push", remote, "main"])).rejects.toThrow(rejected);
    await record(root, sha);
    await expect(git(root, ["push", remote, "main"])).resolves.toBeDefined();
  });

  it("allows branch deletion and refuses release tag deletion and replacement", async () => {
    const { root, sha } = await fixture();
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
