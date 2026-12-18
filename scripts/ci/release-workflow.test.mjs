import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const release = await readFile(".github/workflows/release.yml", "utf8");
const ci = await readFile(".github/workflows/ci.yml", "utf8");
const rust = await readFile(".github/actions/rust/action.yml", "utf8");
const job = (name) => release.slice(release.indexOf(`\n  ${name}:\n`) + 1);
const validate = release.slice(
  release.indexOf("\n  validate:\n"),
  release.indexOf("\n  release:\n"),
);
const build = job("release");

describe("release workflow", () => {
  it("validates on Linux without macOS tooling or build steps", () => {
    expect(validate).toMatch(/runs-on: ubuntu-\d+\.\d+/);
    for (const forbidden of [
      "xcode",
      "rustup",
      "cargo",
      "pnpm",
      "tauri",
      "deploy",
      "actions/cache",
    ])
      expect(validate).not.toContain(forbidden);
    expect(validate).toContain("validate-tag.mjs");
    expect(validate).toContain('require-ci.mjs "${GITHUB_SHA}" "${GITHUB_REF_NAME}"');
  });

  it("builds on one macOS job that waits for validation", () => {
    expect(build).toContain("needs: validate");
    expect(build).toContain("runs-on: xcode-27");
    expect(release.match(/runs-on: xcode/g)).toHaveLength(1);
    expect(release.match(/tauri-apps\/tauri-action@/g)).toHaveLength(1);
  });

  it("never repeats the full validation pipeline or an unsigned universal build", () => {
    expect(release).not.toContain("./deploy");
    expect(release).not.toContain("pipeline");
    expect(release.match(/universal-apple-darwin/g)).toHaveLength(1);
    expect(release.match(/pnpm build/g)).toHaveLength(1);
    expect(build.indexOf("pnpm build && pnpm licenses:generate")).toBeLessThan(
      build.indexOf("tauri-apps/tauri-action"),
    );
    expect(build).toContain('"beforeBuildCommand":null');
    expect(build).toContain("-- --locked");
  });

  it("keeps secrets out of install, cache, license and frontend steps", () => {
    const signed = build.indexOf("tauri-apps/tauri-action");
    expect(build.slice(0, signed)).not.toMatch(/secrets\./);
    expect(build.slice(0, signed)).not.toMatch(/TAURI_SIGNING|GOOGLE_OAUTH_CLIENT_SECRET/);
    expect(validate).not.toMatch(/GOOGLE_OAUTH_CLIENT_SECRET/);
  });

  it("restores only registry, store and pinned-tool caches, never compiled output", () => {
    expect(release).not.toContain("actions/cache");
    expect(release).not.toContain("src-tauri/target");
    expect(rust).not.toContain("target");
    expect(rust).not.toMatch(/cargo install/);
    expect(build).toContain("./.github/actions/rust");
    expect(ci).toContain("./.github/actions/rust");
  });

  it("fails the workflow when draft verification fails, using the draft it built", () => {
    const verify = build.slice(build.indexOf("Verify the uploaded draft"));
    expect(verify).toContain("node scripts/release/verify-release.mjs");
    expect(verify).toContain("steps.build.outputs.releaseId");
    expect(verify.slice(0, verify.indexOf("Summarize"))).not.toMatch(/continue-on-error|\|\| true/);
    expect(release).not.toMatch(/continue-on-error/);
  });

  it("keeps drafts manual, serialized, uncancelled and write access scoped to the build", () => {
    expect(release).toContain("releaseDraft: true");
    expect(release).toMatch(/cancel-in-progress: false/);
    expect(release).toMatch(/^permissions:\n {2}contents: read/m);
    expect(release.match(/contents: write/g)).toHaveLength(1);
    expect(validate).not.toContain("contents: write");
  });

  it("pins every action by commit", () => {
    for (const [, action] of release.matchAll(/uses: (\S+)/g))
      expect(action).toMatch(/^(\.\/|[\w./-]+@[0-9a-f]{40})/);
  });
});
