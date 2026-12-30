import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/release.yml", "utf8");
const [setup, ...steps] = workflow.split(/^ {6}- /m);
const step = (command) => steps.find((text) => text.includes(`signDraft.mjs ${command}`));

describe("signing workflow", () => {
  it("runs on Linux, from main, and only when it is started", () => {
    expect(workflow.match(/runs-on: .*/g)).toEqual(["runs-on: ubuntu-26.04"]);
    expect(setup).toContain("if: github.ref == 'refs/heads/main'");
    expect(setup.match(/^on:\n {2}(\w+):/m)[1]).toBe("workflow_dispatch");
    expect(setup).not.toMatch(/^ {2}(push|pull_request|schedule)/m);
  });

  it("gives the signing key to the signing step only", () => {
    const holders = steps.filter((text) => text.includes("secrets."));
    expect(holders).toEqual([step("sign")]);
    expect(setup).not.toContain("secrets.");
    expect(step("sign")).not.toContain("GH_TOKEN");
  });

  it("validates before signing and uploads last", () => {
    expect(steps.slice(-3)).toEqual([step("fetch"), step("sign"), step("upload")]);
  });

  it("never puts inputs into a command and pins every action", () => {
    for (const command of workflow.match(/run: .*/g)) expect(command).not.toContain("${{");
    for (const action of workflow.match(/uses: .*/g)) expect(action).toMatch(/@[0-9a-f]{40} #/);
    expect(workflow).toContain("persist-credentials: false");
  });
});
