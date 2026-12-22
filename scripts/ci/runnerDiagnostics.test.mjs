import { describe, expect, it, vi } from "vitest";
import { describeJobOutcome, diagnoseRun } from "./runnerDiagnostics.mjs";

describe("describeJobOutcome", () => {
  it("names a runner allocation failure: cancelled, no runner id, no steps", () => {
    const message = describeJobOutcome({
      name: "rust",
      conclusion: "cancelled",
      runner_id: 0,
      steps: [],
    });
    expect(message).toContain("rust: cancelled before GitHub assigned a runner");
    expect(message).toContain("runner allocation failure, not a code or test failure");
  });

  it("does not call a cancellation after real steps ran a runner allocation failure", () => {
    const message = describeJobOutcome({
      name: "rust",
      conclusion: "cancelled",
      runner_id: 42,
      steps: [{ name: "Set up job", conclusion: "success" }],
    });
    expect(message).toBe("rust: cancelled");
    expect(message).not.toContain("runner allocation failure");
  });

  it("reports an ordinary failure plainly", () => {
    expect(
      describeJobOutcome({ name: "rust", conclusion: "failure", runner_id: 7, steps: [{}] }),
    ).toBe("rust: failure");
  });
});

describe("diagnoseRun", () => {
  it("skips when the repository, run id or token is missing", async () => {
    const lines = await diagnoseRun({ owner: "dayctl", repo: "", runId: "1", token: "t" });
    expect(lines).toEqual(["Runner diagnostics skipped: missing repository, run id or token."]);
  });

  it("reports nothing when every job succeeded", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ jobs: [{ name: "rust", conclusion: "success" }] }),
    });
    const lines = await diagnoseRun({
      owner: "dayctl",
      repo: "dayctl",
      runId: "1",
      token: "t",
      fetchImpl,
    });
    expect(lines).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/repos/dayctl/dayctl/actions/runs/1/jobs?filter=latest&per_page=100",
      expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer t" }) }),
    );
  });

  it("describes each unsuccessful job when the API call succeeds", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        jobs: [
          { name: "rust", conclusion: "cancelled", runner_id: 0, steps: [] },
          { name: "webkit", conclusion: "success" },
        ],
      }),
    });
    const lines = await diagnoseRun({
      owner: "dayctl",
      repo: "dayctl",
      runId: "1",
      token: "t",
      fetchImpl,
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("rust: cancelled before GitHub assigned a runner");
  });

  it("reports a plain message when the API call itself fails", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503, statusText: "Busy" });
    const lines = await diagnoseRun({
      owner: "dayctl",
      repo: "dayctl",
      runId: "1",
      token: "t",
      fetchImpl,
    });
    expect(lines).toEqual(["Runner diagnostics unavailable: 503 Busy"]);
  });

  it("never prints the token, in output or in a thrown error", async () => {
    const secret = "ghs_super-secret-token";
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        jobs: [{ name: "rust", conclusion: "cancelled", runner_id: 0, steps: [] }],
      }),
    });
    const lines = await diagnoseRun({
      owner: "dayctl",
      repo: "dayctl",
      runId: "1",
      token: secret,
      fetchImpl,
    });
    expect(lines.join("\n")).not.toContain(secret);
  });
});
