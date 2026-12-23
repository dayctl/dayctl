import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { aggregateFailures, assertAggregate, requiredJobs } from "./aggregate.mjs";
import { executePipeline, groups, validationStages } from "./pipeline.mjs";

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
      "Application tests",
      "Infrastructure tests",
      "Distribution tests",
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

  it("builds the frontend once before Rust license generation", () => {
    const rust = names("rust");
    expect(rust.filter((name) => name === "Production frontend build")).toHaveLength(1);
    expect(rust.indexOf("Production frontend build")).toBeLessThan(
      rust.indexOf("License policy and resources"),
    );
    expect(names("frontend")).not.toContain("Production frontend build");
  });

  it("rejects unknown groups and partial release validation", async () => {
    for (const [profile, group] of [
      ["checks", "everything"],
      ["release-equivalent", "frontend"],
    ])
      await expect(executePipeline(process.cwd(), profile, {}, group)).rejects.toThrow(
        /Unknown (validation group|pipeline profile)/,
      );
  });
});

describe("aggregate check", () => {
  it("passes only when every required job succeeded", () => {
    expect(aggregateFailures(succeeded())).toEqual([]);
  });

  it.each(["failure", "cancelled", "skipped", "abandoned"])("fails on a %s job", (result) => {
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
    for (const group of groups) {
      const job = ["rust", "webkit"].includes(group) ? "native" : group;
      expect(workflow).toContain(`\n  ${job}:\n`);
      expect(workflow).toContain(`node scripts/ci/cli.mjs pipeline checks ${group}`);
    }
    const aggregate = workflow.slice(workflow.indexOf("\n  checks:\n"));
    expect(aggregate).toContain("name: checks");
    expect(aggregate).toContain("if: always()");
    expect(aggregate).toContain(`needs: [${requiredJobs.join(", ")}]`);
    expect(workflow).toContain("cancel-in-progress: true");
  });

  it("keeps exactly one macOS job, holding only Rust validation", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const section = (name, next) =>
      workflow.slice(workflow.indexOf(`\n  ${name}:\n`), workflow.indexOf(`\n  ${next}:\n`));
    const native = section("native", "browser");
    expect(native).toContain("runs-on: macos-15");
    expect(native).toContain("pipeline checks rust");
    expect(native).not.toContain("pipeline checks webkit");
    expect(native.match(/uses: \.\/\.github\/actions\/setup/g)).toHaveLength(1);
    expect(native).not.toContain("matrix:");
    expect(workflow.match(/runs-on: macos-\d+/g)).toHaveLength(1);
  });

  it("runs the browser suite on Linux with its own system dependencies", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const browser = workflow.slice(
      workflow.indexOf("\n  browser:\n"),
      workflow.indexOf("\n  checks:\n"),
    );
    expect(browser).toContain("runs-on: ubuntu-24.04");
    expect(browser).toContain("playwright install-deps webkit");
    expect(browser).toContain("pipeline checks webkit");
    expect(browser).toContain("path: ~/.cache/ms-playwright");
    expect(browser).not.toContain("PLAYWRIGHT_SHARD");
  });

  it("diagnoses unsuccessful jobs before aggregating, read-only and non-fatal", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    const checks = workflow.slice(workflow.indexOf("\n  checks:\n"));
    expect(checks).toContain("actions: read");
    expect(checks.indexOf("diagnose-run")).toBeLessThan(checks.indexOf("cli.mjs aggregate"));
    expect(checks).toMatch(/diagnose-run.*\|\| true/);
  });

  it("pins every external action to a commit", async () => {
    for (const file of [
      ".github/workflows/ci.yml",
      ".github/workflows/release.yml",
      ".github/actions/setup/action.yml",
      ".github/actions/rust/action.yml",
    ])
      for (const [, action] of (await read(file)).matchAll(/uses: (\S+)/g))
        expect(action).toMatch(/^(\.\/|[\w./-]+@[0-9a-f]{40}$)/);
  });

  it("runs independent validation jobs concurrently", async () => {
    const workflow = await read(".github/workflows/ci.yml");

    for (const group of requiredJobs) {
      const job = workflow.match(new RegExp(`^  ${group}:\\n(?:^    .*\\n|^\\n)*`, "m"))?.[0];

      expect(job).toBeDefined();
      expect(job).not.toMatch(/^\s+needs:/m);
    }

    expect(workflow).not.toMatch(/^\s+max-parallel:/m);
  });

  it("includes dependency review in the fail-closed aggregate", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    expect(requiredJobs).toContain("dependency-review");
    expect(workflow).toContain("needs: [migrations, frontend, native, browser, dependency-review]");
    expect(workflow).toContain("if: github.event_name == 'pull_request'");
  });

  it("keeps pnpm cache inputs pinned and lockfile-based", async () => {
    const setup = await read(".github/actions/setup/action.yml");
    expect(setup).toContain("node-version: 24.24.0");
    expect(setup).toContain("pnpm12.25.1");
    expect(setup).toContain("hashFiles('pnpm-lock.yaml')");
    expect(setup).not.toContain("hashFiles('pnpm-lock.yaml', 'package.json')");
  });
});
