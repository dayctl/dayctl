import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { aggregateFailures, assertAggregate, requiredJobs } from "./aggregate.mjs";
import { executePipeline, groups, mayRecord, validationStages } from "./pipeline.mjs";

const read = (file) => readFile(path.join(process.cwd(), file), "utf8");
const names = (group) => validationStages(process.cwd(), {}, group).map(([name]) => name);
const succeeded = () => Object.fromEntries(requiredJobs.map((job) => [job, { result: "success" }]));

describe("validation groups", () => {
  it("keeps every mandatory stage in the full run", () => {
    expect(names()).toEqual([
      "Migration history",
      "Frontend lint",
      "Formatting",
      "TypeScript",
      "Vitest",
      "Production frontend build",
      "Rust dependency preparation",
      "License policy and resources",
      "Rust formatting",
      "Rust Clippy",
      "Rust tests",
      "WebKit browser smoke tests",
    ]);
  });

  it("covers the full run with the union of the groups", () => {
    expect(new Set(groups.flatMap((group) => names(group)))).toEqual(new Set(names()));
  });

  it("builds the frontend before anything that reads the bundle", () => {
    const rust = names("rust");
    for (const dependent of ["License policy and resources", "Rust Clippy", "Rust tests"])
      expect(rust.indexOf("Production frontend build")).toBeLessThan(rust.indexOf(dependent));
  });

  it("rejects unknown groups and partial release validation", async () => {
    for (const [profile, group] of [
      ["checks", "everything"],
      ["release-equivalent", "frontend"],
    ])
      await expect(executePipeline(process.cwd(), profile, {}, group)).rejects.toThrow(
        "Unknown validation group",
      );
  });

  it("records only a complete run of an unchanged clean commit", () => {
    const clean = { sha: "a", dirty: false };
    expect(mayRecord(null, clean, clean)).toBe(true);
    expect(mayRecord("rust", clean, clean)).toBe(false);
    expect(mayRecord(null, { ...clean, dirty: true }, clean)).toBe(false);
    expect(mayRecord(null, clean, { ...clean, dirty: true })).toBe(false);
    expect(mayRecord(null, clean, { ...clean, sha: "b" })).toBe(false);
  });
});

describe("aggregate check", () => {
  it("passes only when every required job succeeded", () => {
    expect(aggregateFailures(succeeded())).toEqual([]);
  });

  it.each(["failure", "cancelled", "skipped"])("fails on a %s job", (result) => {
    for (const job of requiredJobs)
      expect(aggregateFailures({ ...succeeded(), [job]: { result } })).toEqual([
        `${job}: ${result}`,
      ]);
  });

  it("fails on a missing or unexpected unsuccessful job", () => {
    expect(() => assertAggregate("")).toThrow("Required jobs did not succeed");
    expect(aggregateFailures({ ...succeeded(), extra: { result: "failure" } })).toEqual([
      "extra: failure",
    ]);
  });
});

describe("workflows", () => {
  it("runs every group and aggregates it under the required check name", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    expect(requiredJobs).toEqual(groups);
    for (const group of groups) {
      expect(workflow).toContain(`\n  ${group}:\n`);
      expect(workflow).toContain(`node scripts/ci/cli.mjs pipeline checks ${group}`);
    }
    const aggregate = workflow.slice(workflow.indexOf("\n  checks:\n"));
    expect(aggregate).toContain("name: checks");
    expect(aggregate).toContain("if: always()");
    expect(aggregate).toContain(`needs: [${requiredJobs.join(", ")}]`);
    expect(workflow).toContain("cancel-in-progress: true");
  });

  it("pins every external action to a commit", async () => {
    for (const file of [
      ".github/workflows/ci.yml",
      ".github/workflows/release.yml",
      ".github/actions/setup/action.yml",
    ])
      for (const [, action] of (await read(file)).matchAll(/uses: (\S+)/g))
        expect(action).toMatch(/^(\.\/|[\w./-]+@[0-9a-f]{40}$)/);
  });

  it("validates releases in full without restoring any CI cache", async () => {
    const release = await read(".github/workflows/release.yml");
    expect(release).toContain("run: ./deploy build");
    expect(release).toContain("require-ci.mjs");
    expect(release).not.toContain("actions/cache");
    expect(release).not.toContain("./.github/actions/setup");
  });
});
