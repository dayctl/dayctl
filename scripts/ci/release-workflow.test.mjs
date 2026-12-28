import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { MACOS_TARGETS } from "../release/macosArtifacts.mjs";

const release = await readFile(".github/workflows/release.yml", "utf8");
const ci = await readFile(".github/workflows/ci.yml", "utf8");
const rust = await readFile(".github/actions/rust/action.yml", "utf8");
const workflow = JSON.parse(
  execFileSync(
    "ruby",
    ["-ryaml", "-rjson", "-e", "puts JSON.generate(YAML.safe_load(STDIN.read))"],
    { encoding: "utf8", input: release },
  ),
);
const section = (from, to) =>
  release.slice(release.indexOf(`\n  ${from}:\n`), to && release.indexOf(`\n  ${to}:\n`));
const validate = section("validate", "build");
const build = section("build", "release");
const assemble = section("release");
const steps = (name) => workflow.jobs[name].steps;
const withSecrets = (name) =>
  steps(name)
    .filter((step) => JSON.stringify(step.env ?? {}).includes("secrets."))
    .map((step) => step.name);

describe("release workflow", () => {
  it("starts only by hand, so it never competes with a local release", () => {
    expect(release).toMatch(/\non:\n {2}workflow_dispatch:\n\npermissions:/);
  });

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

  it("keeps release packaging on xcode-27, independent of CI's Rust runner", () => {
    expect(workflow.jobs.build["runs-on"]).toBe("xcode-27");
    expect(workflow.jobs.release["runs-on"]).toBe("xcode-27");
  });

  it("builds both architectures in parallel from the shared catalog", () => {
    expect(workflow.jobs.build.needs).toBe("validate");
    expect(workflow.jobs.build["runs-on"]).toBe("xcode-27");
    expect(workflow.jobs.build.strategy).toEqual({
      "fail-fast": false,
      matrix: "${{ fromJSON(needs.validate.outputs.matrix) }}",
    });
    expect(release).not.toMatch(/apple-darwin.*--bundles|universal-apple-darwin/);
    const output = execFileSync("node", ["scripts/release/macosArtifacts.mjs"], {
      encoding: "utf8",
    });
    expect(JSON.parse(output.slice("matrix=".length)).include).toEqual(
      MACOS_TARGETS.map(({ target, suffix }) => ({ target, suffix })),
    );
  });

  it("never repeats the validation pipeline or the frontend build inside Tauri", () => {
    expect(release).not.toContain("./deploy");
    expect(release).not.toContain("pipeline");
    expect(release.match(/pnpm build/g)).toHaveLength(1);
    expect(build.indexOf("pnpm build && pnpm licenses:generate")).toBeLessThan(
      build.indexOf("pnpm tauri build"),
    );
    expect(build).toContain('"beforeBuildCommand":null');
    expect(build).toContain("-- --locked");
  });

  it("scopes signing secrets to the signing steps", () => {
    expect(withSecrets("build")).toEqual(["Build signed application, DMG and updater archive"]);
    expect(withSecrets("release")).toEqual([
      "Create the universal updater bridge",
      "Assemble and upload the draft release",
      "Verify the uploaded draft",
    ]);
    for (const step of steps("release").slice(-3))
      expect(JSON.stringify(step.env)).not.toContain("TAURI_SIGNING");
    expect(validate).not.toMatch(/GOOGLE_OAUTH_CLIENT_SECRET/);
  });

  it("passes the public Microsoft client ID to the build and never treats it as a secret", () => {
    expect(build).toContain("MICROSOFT_OAUTH_CLIENT_ID: ${{ vars.MICROSOFT_OAUTH_CLIENT_ID }}");
    expect(release).not.toContain("secrets.MICROSOFT");
  });

  it("restores only registry and pinned-tool caches, never compiled output", () => {
    expect(release).not.toContain("actions/cache");
    expect(release).not.toContain("src-tauri/target");
    expect(rust).not.toContain("target");
    expect(build).toContain("./.github/actions/rust");
    expect(ci).toContain("./.github/actions/rust");
  });

  it("assembles one draft only after every build succeeds", () => {
    expect(workflow.jobs.release.needs).toEqual(["validate", "build"]);
    expect(workflow.jobs.release.if).toBeUndefined();
    expect(release.match(/publishDraft\.mjs/g)).toHaveLength(1);
    expect(release).not.toMatch(/tauri-action|continue-on-error|\|\| true/);
    expect(assemble.indexOf("publishDraft.mjs")).toBeLessThan(
      assemble.indexOf("verify-release.mjs"),
    );
  });

  it("keeps runs serialized and write access scoped to the assembly job", () => {
    expect(workflow.concurrency["cancel-in-progress"]).toBe(false);
    expect(workflow.permissions).toEqual({ contents: "read", actions: "read" });
    expect(workflow.jobs.build.permissions).toBeUndefined();
    expect(release.match(/contents: write/g)).toHaveLength(1);
    expect(assemble).toContain("contents: write");
  });

  it("pins every action by commit", () => {
    for (const job of Object.values(workflow.jobs))
      for (const { uses } of job.steps)
        if (uses) expect(uses).toMatch(/^(\.\/|[\w./-]+@[0-9a-f]{40}$)/);
  });
});
