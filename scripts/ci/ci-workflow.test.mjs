import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const ci = await readFile(".github/workflows/ci.yml", "utf8");
const workflow = JSON.parse(
  execFileSync(
    "ruby",
    ["-ryaml", "-rjson", "-e", "puts JSON.generate(YAML.safe_load(STDIN.read))"],
    { encoding: "utf8", input: ci },
  ),
);

const jobNames = ["dependency-review", "frontend", "native", "browser"];

describe("CI workflow", () => {
  it("defines exactly the expected, independent jobs", () => {
    expect(Object.keys(workflow.jobs).sort()).toEqual([...jobNames].sort());
  });

  it("runs every job unconditionally, with no classifier or aggregate layer", () => {
    for (const name of jobNames) {
      expect(workflow.jobs[name].needs).toBeUndefined();
      expect(workflow.jobs[name].if).toBeUndefined();
    }
    expect(ci).not.toContain("\n  plan:\n");
    expect(ci).not.toContain("\n  checks:\n");
    expect(ci).not.toMatch(/cli\.mjs (pipeline|aggregate)/);
  });

  it("runs on the cheapest runner that can do the job", () => {
    expect(workflow.jobs["dependency-review"]["runs-on"]).toBe("ubuntu-26.04");
    expect(workflow.jobs.frontend["runs-on"]).toBe("ubuntu-26.04");
    expect(workflow.jobs.native["runs-on"]).toBe("macos-15-intel");
    expect(workflow.jobs.browser["runs-on"]).toBe("ubuntu-24.04");
  });

  it("keys the compiled-dependency cache by OS and architecture", () => {
    const restore = ci.match(/Restore compiled dependencies[\s\S]*?key: (.+)\n/)?.[1];
    expect(restore).toContain("runner.os");
    expect(restore).toContain("runner.arch");
  });

  it("gates only the dependency-review step, not the job, on pull requests", () => {
    const [step] = workflow.jobs["dependency-review"].steps;
    expect(step.if).toBe("github.event_name == 'pull_request'");
  });

  it("cancels superseded pull request runs but never a main commit's run", () => {
    expect(workflow.concurrency).toEqual({
      group: "ci-${{ github.event.pull_request.number || github.sha }}",
      "cancel-in-progress": "${{ github.event_name == 'pull_request' }}",
    });
  });

  it("runs the smoke suite on pull requests and main, and the complete suite on request", () => {
    const steps = workflow.jobs.browser.steps.map((step) => step.run);
    expect(steps).toContain(
      "pnpm ${{ github.event_name == 'workflow_dispatch' && 'test:browser' || 'check:webkit' }}",
    );
  });

  it("pins every action by commit", () => {
    for (const job of Object.values(workflow.jobs))
      for (const { uses } of job.steps)
        if (uses) expect(uses).toMatch(/^(\.\/|[\w./-]+@[0-9a-f]{40}$)/);
  });
});
