import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGitHub } from "./fakeGitHub.mjs";

let github;
vi.mock("node:child_process", async (original) => ({
  ...(await original()),
  execFileSync: (command, args) => github.execute(command, args),
}));
const { signDraft } = await import("./signingRun.mjs");

beforeEach(() => {
  github = fakeGitHub();
});

describe("signing run", () => {
  it("starts the workflow of main for the tag and watches that run", () => {
    signDraft("v1.2.3", "sums");
    expect(github.calls[0]).toBe(
      "gh workflow run release.yml --ref main --raw-field tag=v1.2.3 --raw-field checksums=sums",
    );
    expect(github.calls[1]).toContain("gh run watch 42 --exit-status");
  });

  it("explains how to continue after a failed run", () => {
    github.signingFails = true;
    expect(() => signDraft("v1.2.3", "sums")).toThrow("gh run view 42 --log-failed");
  });

  it("does not guess the run when GitHub does not name it", () => {
    github.runUrl = "";
    expect(() => signDraft("v1.2.3", "sums")).toThrow("did not name the run");
    expect(github.called("run watch")).toEqual([]);
  });
});
