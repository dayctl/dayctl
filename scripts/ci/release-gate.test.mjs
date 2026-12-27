import { beforeEach, describe, expect, it, vi } from "vitest";

const gh = { code: 0, stdout: "", stderr: "" };
vi.mock("./process.mjs", () => ({
  run: async (command, args) =>
    command === "git"
      ? { code: 0, stdout: "https://github.com/dayctl/dayctl.git\n", stderr: "" }
      : ((gh.args = args), { ...gh }),
}));

const { releaseRuns, remoteCiStatus, requireRemoteCi, requireUnpublishedRelease } =
  await import("./release.mjs");
const sha = "a".repeat(40);
const ciRun = (overrides = {}) => ({
  head_sha: sha,
  event: "push",
  head_branch: "main",
  run_number: 1,
  status: "completed",
  conclusion: "success",
  ...overrides,
});
const respond = (...runs) =>
  Object.assign(gh, { code: 0, stdout: JSON.stringify({ workflow_runs: runs }) });

beforeEach(() => Object.assign(gh, { code: 0, stdout: "", stderr: "" }));

describe("release CI gate", () => {
  it("accepts only a completed successful main push run of the exact commit", async () => {
    respond(ciRun());
    await expect(requireRemoteCi("/repo", sha)).resolves.toBeUndefined();
  });

  it.each([
    ["another commit", { head_sha: "b".repeat(40) }],
    ["a pull request run", { event: "pull_request" }],
    ["a run of another branch", { head_branch: "feature" }],
    ["a failed run", { conclusion: "failure" }],
    ["a cancelled run", { conclusion: "cancelled" }],
    ["a skipped run", { conclusion: "skipped" }],
    ["a pending run", { status: "in_progress", conclusion: null }],
  ])("rejects %s", async (_, overrides) => {
    respond(ciRun(overrides));
    await expect(requireRemoteCi("/repo", sha)).rejects.toThrow();
  });

  it("tells the maintainer to wait for a pending run", async () => {
    respond(ciRun({ status: "in_progress", conclusion: null }));
    await expect(requireRemoteCi("/repo", sha)).rejects.toThrow("Wait for it to succeed");
  });

  it("judges by the newest run, so a stale success cannot hide a later failure", async () => {
    respond(ciRun({ run_number: 1 }), ciRun({ run_number: 2, conclusion: "failure" }));
    await expect(requireRemoteCi("/repo", sha)).rejects.toThrow("failure");
  });

  it("fails closed without runs, on API errors and on unreadable responses", async () => {
    respond();
    expect((await remoteCiStatus("/repo", sha, true)).state).toBe("unknown");
    Object.assign(gh, { code: 1 });
    expect((await remoteCiStatus("/repo", sha, true)).state).toBe("unknown");
    Object.assign(gh, { code: 0, stdout: "{" });
    expect((await remoteCiStatus("/repo", sha, true)).state).toBe("unknown");
  });

  it("queries only the CI workflow for the exact commit", async () => {
    respond(ciRun());
    await remoteCiStatus("/repo", sha, true);
    expect(gh.args.at(-1)).toContain(`/actions/workflows/ci.yml/runs?head_sha=${sha}`);
  });
});

describe("release publication guard", () => {
  it("allows an unpublished tag only on a definite not-found answer", async () => {
    Object.assign(gh, { code: 1, stderr: "gh: Not Found (HTTP 404)" });
    await expect(requireUnpublishedRelease("/repo", "v1.2.3")).resolves.toBeUndefined();
  });

  it("allows retrying a matching draft and refuses published releases", async () => {
    Object.assign(gh, { code: 0, stdout: JSON.stringify({ tag_name: "v1.2.3", draft: true }) });
    await expect(requireUnpublishedRelease("/repo", "v1.2.3")).resolves.toBeUndefined();
    Object.assign(gh, { stdout: JSON.stringify({ tag_name: "v1.2.3", draft: false }) });
    await expect(requireUnpublishedRelease("/repo", "v1.2.3")).rejects.toThrow("immutable");
  });

  it("refuses mismatched or unavailable release state", async () => {
    Object.assign(gh, { code: 0, stdout: JSON.stringify({ tag_name: "v9.9.9", draft: true }) });
    await expect(requireUnpublishedRelease("/repo", "v1.2.3")).rejects.toThrow("different tag");
    Object.assign(gh, { code: 1, stderr: "HTTP 502" });
    await expect(requireUnpublishedRelease("/repo", "v1.2.3")).rejects.toThrow("unavailable");
  });
});

describe("GitHub release runs", () => {
  const releaseRun = (overrides = {}) => ({
    id: 7,
    run_number: 2,
    run_attempt: 2,
    head_sha: sha,
    head_branch: "v1.2.3",
    head_repository: { full_name: "dayctl/dayctl" },
    status: "completed",
    conclusion: "failure",
    ...overrides,
  });

  it("lists finished runs, newest first, of the exact tag and commit in this repository", async () => {
    respond(
      releaseRun(),
      releaseRun({ id: 6, run_number: 1, conclusion: "success" }),
      releaseRun({ id: 8, head_sha: "b".repeat(40) }),
      releaseRun({ id: 9, head_branch: "main" }),
      releaseRun({ id: 10, head_repository: { full_name: "fork/dayctl" } }),
    );
    await expect(releaseRuns("/repo", "v1.2.3", sha)).resolves.toEqual([
      { runId: "7", runAttempt: 2, conclusion: "failure" },
      { runId: "6", runAttempt: 2, conclusion: "success" },
    ]);
  });

  it("refuses to compete with an active run or to guess when GitHub is unavailable", async () => {
    respond(releaseRun({ status: "queued", conclusion: null }));
    await expect(releaseRuns("/repo", "v1.2.3", sha)).rejects.toThrow("is active");
    Object.assign(gh, { code: 1, stderr: "HTTP 502" });
    await expect(releaseRuns("/repo", "v1.2.3", sha)).rejects.toThrow("unavailable");
  });
});
