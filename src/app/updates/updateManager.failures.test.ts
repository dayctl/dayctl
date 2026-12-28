import { describe, expect, it, vi } from "vitest";
import { createUpdateManager } from "./updateManager";

import { createCandidate } from "./updateManager.testSupport";

describe("updateManager", () => {
  it("handles check failures", async () => {
    const manager = createUpdateManager({
      check: () => Promise.reject(new Error("offline")),
    });

    await manager.check(() => true);

    expect(manager.getSnapshot()).toMatchObject({
      status: "error",
      operation: "check",
    });
  });

  it("handles download failures", async () => {
    const candidate = createCandidate("0.1.6");

    candidate.download = vi.fn(() => Promise.reject(new Error("network error")));

    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(candidate.dispose).toHaveBeenCalledOnce();

    expect(manager.getSnapshot()).toMatchObject({
      status: "error",
      operation: "download",
    });
  });

  it("retries a failed download of the approved version", async () => {
    const failing = createCandidate("0.2.0");
    failing.download = vi.fn(() => Promise.reject(new Error("network error")));
    const working = createCandidate("0.2.0");
    const check = vi.fn().mockResolvedValueOnce(failing).mockResolvedValueOnce(working);
    const manager = createUpdateManager({ check });

    await manager.check(() => false);
    await manager.download();
    expect(manager.getSnapshot()).toMatchObject({ status: "error", update: { version: "0.2.0" } });

    await manager.retry();
    expect(working.download).toHaveBeenCalledOnce();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it("asks again when a retry finds a different version", async () => {
    const failing = createCandidate("0.2.0");
    failing.download = vi.fn(() => Promise.reject(new Error("network error")));
    const newer = createCandidate("0.3.0");
    const check = vi.fn().mockResolvedValueOnce(failing).mockResolvedValueOnce(newer);
    const manager = createUpdateManager({ check });

    await manager.check(() => false);
    await manager.download();
    await manager.retry();

    expect(newer.download).not.toHaveBeenCalled();
    expect(manager.getSnapshot()).toMatchObject({
      status: "available",
      update: { version: "0.3.0" },
    });
  });

  it("keeps the failed download retryable while offline", async () => {
    const failing = createCandidate("0.2.0");
    failing.download = vi.fn(() => Promise.reject(new Error("network error")));
    const check = vi.fn().mockResolvedValueOnce(failing).mockRejectedValue(new Error("offline"));
    const manager = createUpdateManager({ check });

    await manager.check(() => false);
    await manager.download();
    await manager.retry();

    expect(manager.getSnapshot()).toMatchObject({
      status: "error",
      operation: "download",
      update: { version: "0.2.0" },
    });
  });
});
