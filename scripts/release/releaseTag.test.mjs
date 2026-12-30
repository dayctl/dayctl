import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let releases;
vi.mock("node:child_process", async (original) => {
  const real = await original();
  return {
    ...real,
    execFileSync: (command, args, options) =>
      command === "gh"
        ? JSON.stringify(releases)
        : real.execFileSync(command, args, { ...options, stdio: "pipe" }),
  };
});
const { pushTag, selectCommit } = await import("./releaseTag.mjs");

const tag = "v1.2.3";
let root;
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const remoteTag = () => git("ls-remote", "origin", `refs/tags/${tag}^{}`).split("\t")[0];
function commit(message) {
  git("commit", "--quiet", "--allow-empty", "--message", message);
  git("push", "--quiet", "origin", "main");
  return git("rev-parse", "HEAD");
}

beforeEach(() => {
  releases = [];
  root = mkdtempSync(join(tmpdir(), "dayctl-tag-test-"));
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null");
  for (const role of ["AUTHOR", "COMMITTER"]) {
    vi.stubEnv(`GIT_${role}_NAME`, "Test");
    vi.stubEnv(`GIT_${role}_EMAIL`, "test@example.com");
  }
  git("init", "--quiet", "--bare", join(root, "origin.git"));
  git("init", "--quiet", "--initial-branch=main", join(root, "work"));
  vi.stubEnv("GIT_DIR", join(root, "work/.git"));
  vi.stubEnv("GIT_WORK_TREE", join(root, "work"));
  git("remote", "add", "origin", join(root, "origin.git"));
  commit("first");
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("release tag", () => {
  it("tags the current commit of main and reuses that tag after main moved on", () => {
    const first = git("rev-parse", "HEAD");
    expect(selectCommit(tag)).toEqual({ commit: first, tagged: false });
    pushTag(tag, first);
    expect(remoteTag()).toBe(first);
    commit("second");
    expect(selectCommit(tag)).toEqual({ commit: first, tagged: true });
  });

  it("pushes a tag that an interrupted run created locally", () => {
    const first = git("rev-parse", "HEAD");
    git("tag", "-a", tag, "-m", tag);
    commit("second");
    const selected = selectCommit(tag);
    expect(selected).toEqual({ commit: first, tagged: false });
    pushTag(tag, selected.commit);
    expect(remoteTag()).toBe(first);
  });

  it("refuses a published release", () => {
    releases = [{ tagName: tag, isDraft: false }];
    expect(() => selectCommit(tag)).toThrow("already published");
  });

  it("refuses a local tag that differs from GitHub and leaves both alone", () => {
    const first = git("rev-parse", "HEAD");
    pushTag(tag, first);
    const second = commit("second");
    git("tag", "--force", "-a", tag, "-m", tag, second);
    expect(() => selectCommit(tag)).toThrow();
    expect(remoteTag()).toBe(first);
  });

  it("refuses a tag outside main", () => {
    git("checkout", "--quiet", "-b", "other");
    git("commit", "--quiet", "--allow-empty", "--message", "other");
    pushTag(tag, git("rev-parse", "HEAD"));
    git("checkout", "--quiet", "main");
    expect(() => selectCommit(tag)).toThrow("not part of main");
  });

  it("refuses changed files, another branch and commits missing on GitHub", () => {
    writeFileSync(join(root, "work/file"), "x");
    expect(() => selectCommit(tag)).toThrow("not clean");
    rmSync(join(root, "work/file"));
    git("checkout", "--quiet", "-b", "other");
    expect(() => selectCommit(tag)).toThrow("main branch");
    git("checkout", "--quiet", "main");
    git("commit", "--quiet", "--allow-empty", "--message", "local");
    expect(() => selectCommit(tag)).toThrow("must match origin/main");
  });
});
