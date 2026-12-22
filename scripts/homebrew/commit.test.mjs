import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { newCask } from "./cask.mjs";
import { commitCaskUpdate } from "./commit.mjs";

const source = newCask("0.1.8", "a".repeat(64));
const checksum = "a".repeat(64);
const roots = [];

function git(directory, args) {
  return execFileSync("git", args, {
    cwd: directory,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "dayctl-tap-git-test-"));
  roots.push(root);
  const repository = join(root, "tap");
  const remote = join(root, "remote.git");
  await mkdir(join(repository, "Casks"), { recursive: true });
  await writeFile(join(repository, "Casks/dayctl.rb"), source);
  git(root, ["init", "--bare", remote]);
  git(repository, ["init", "-b", "main"]);
  git(repository, ["config", "user.name", "Fixture"]);
  git(repository, ["config", "user.email", "fixture@example.test"]);
  git(repository, ["add", "Casks/dayctl.rb"]);
  git(repository, ["commit", "-m", "initial cask"]);
  git(repository, ["remote", "add", "origin", remote]);
  git(repository, ["push", "-u", "origin", "main"]);
  git(remote, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  return { root, repository, remote };
}

afterEach(async () => {
  delete process.env.TAP_DIRECTORY;
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true, maxRetries: 5 })),
  );
});

describe("Homebrew cask commits", () => {
  it("pushes one update and makes repeated execution a no-op", async () => {
    const value = await fixture();
    await writeFile(
      join(value.repository, "Casks/dayctl.rb"),
      source.replace('version "0.1.8"', 'version "0.1.9"').replace(checksum, "b".repeat(64)),
    );
    process.env.TAP_DIRECTORY = value.repository;
    await commitCaskUpdate();
    const first = git(value.remote, ["rev-parse", "refs/heads/main"]).trim();
    expect(git(value.remote, ["show", "refs/heads/main:Casks/dayctl.rb"])).toContain(
      'version "0.1.9"',
    );
    await commitCaskUpdate();
    expect(git(value.remote, ["rev-parse", "refs/heads/main"]).trim()).toBe(first);
  });

  it("pushes the first cask to a tap that has none", async () => {
    const value = await fixture();
    git(value.repository, ["rm", "-q", "Casks/dayctl.rb"]);
    git(value.repository, ["commit", "-m", "empty tap"]);
    git(value.repository, ["push", "origin", "main"]);
    await mkdir(join(value.repository, "Casks"), { recursive: true });
    await writeFile(join(value.repository, "Casks/dayctl.rb"), source);
    process.env.TAP_DIRECTORY = value.repository;
    await commitCaskUpdate();
    expect(git(value.remote, ["show", "refs/heads/main:Casks/dayctl.rb"])).toBe(source);
  });

  async function competitorPush(value, files, message) {
    const competitor = join(value.root, `competitor-${Math.random().toString(36).slice(2)}`);
    git(value.root, ["clone", value.remote, competitor]);
    git(competitor, ["config", "user.name", "Fixture"]);
    git(competitor, ["config", "user.email", "fixture@example.test"]);
    for (const [name, text] of Object.entries(files)) await writeFile(join(competitor, name), text);
    git(competitor, ["add", "."]);
    git(competitor, ["commit", "-m", message]);
    git(competitor, ["push", "origin", "main"]);
  }

  const updated = (version, digest) =>
    source.replace('version "0.1.8"', `version "${version}"`).replace(checksum, digest);

  it("rechecks a moved remote and keeps unrelated remote work without forcing", async () => {
    const value = await fixture();
    await writeFile(join(value.repository, "Casks/dayctl.rb"), updated("0.1.9", "b".repeat(64)));
    await competitorPush(value, { "README.md": "concurrent change\n" }, "concurrent change");
    process.env.TAP_DIRECTORY = value.repository;
    await commitCaskUpdate();
    expect(git(value.remote, ["show", "refs/heads/main:Casks/dayctl.rb"])).toContain(
      'version "0.1.9"',
    );
    expect(git(value.remote, ["show", "refs/heads/main:README.md"])).toContain("concurrent change");
  });

  it("refuses to overwrite a newer cask published while the job was running", async () => {
    const value = await fixture();
    await writeFile(join(value.repository, "Casks/dayctl.rb"), updated("0.2.0", "b".repeat(64)));
    await competitorPush(value, { "Casks/dayctl.rb": updated("0.2.2", "c".repeat(64)) }, "newer");
    const before = git(value.remote, ["rev-parse", "refs/heads/main"]);
    process.env.TAP_DIRECTORY = value.repository;
    await expect(commitCaskUpdate()).rejects.toThrow(/downgrade/);
    expect(git(value.remote, ["rev-parse", "refs/heads/main"])).toBe(before);
  });

  it("does not create a duplicate commit when another run already published the same release", async () => {
    const value = await fixture();
    const next = updated("0.2.2", "c".repeat(64));
    await writeFile(join(value.repository, "Casks/dayctl.rb"), next);
    await competitorPush(value, { "Casks/dayctl.rb": next }, "other run");
    const before = git(value.remote, ["rev-parse", "refs/heads/main"]);
    process.env.TAP_DIRECTORY = value.repository;
    await commitCaskUpdate();
    expect(git(value.remote, ["rev-parse", "refs/heads/main"])).toBe(before);
  });

  it("rejects an unexpected artifact change for the same version", async () => {
    const value = await fixture();
    await writeFile(join(value.repository, "Casks/dayctl.rb"), updated("0.2.2", "c".repeat(64)));
    await competitorPush(value, { "Casks/dayctl.rb": updated("0.2.2", "d".repeat(64)) }, "other");
    process.env.TAP_DIRECTORY = value.repository;
    await expect(commitCaskUpdate()).rejects.toThrow(/different checksum/);
  });
});
