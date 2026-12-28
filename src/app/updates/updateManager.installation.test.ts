import { describe, expect, it, vi } from "vitest";
import { createUpdateManager } from "./updateManager";

import { createCandidate } from "./updateManager.testSupport";

describe("updateManager", () => {
  it("rechecks the automatic patch preference before installation", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({ check: () => Promise.resolve(candidate) });
    let enabled = true;

    await manager.check(() => enabled);
    enabled = false;

    expect(
      await manager.install(
        () => () => undefined,
        true,
        () => enabled,
      ),
    ).toBe(false);
    expect(candidate.install).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it("keeps manual patch installation available when automatic patches are disabled", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({ check: () => Promise.resolve(candidate) });

    await manager.check(() => true);

    expect(
      await manager.install(
        () => () => undefined,
        true,
        () => false,
      ),
    ).toBe(false);
    expect(await manager.install(() => () => undefined)).toBe(true);
    expect(candidate.install).toHaveBeenCalledOnce();
  });

  it("installs a downloaded update when safe", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(await manager.install(() => () => undefined)).toBe(true);
    expect(candidate.install).toHaveBeenCalledOnce();
    expect(candidate.dispose).toHaveBeenCalledOnce();
    expect(manager.getSnapshot().status).toBe("installed");
  });

  it("preserves a downloaded update when installation is unsafe", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(await manager.install(() => null)).toBe(false);
    expect(candidate.install).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it("prevents concurrent installations", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    await Promise.all([
      manager.install(() => () => undefined),
      manager.install(() => () => undefined),
    ]);

    expect(candidate.install).toHaveBeenCalledOnce();
  });

  it("handles installation failures", async () => {
    const candidate = createCandidate("0.1.6");

    candidate.install = vi.fn(() => Promise.reject(new Error("installation failed")));

    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(await manager.install(() => () => undefined)).toBe(false);

    expect(manager.getSnapshot()).toMatchObject({
      status: "error",
      operation: "install",
    });
  });

  it("installs automatic patches without restarting", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    const installed = await manager.install(
      () => () => undefined,
      true,
      () => true,
    );

    expect(installed).toBe(true);
    expect(candidate.install).toHaveBeenCalledOnce();
    expect(candidate.activate).toHaveBeenCalledExactlyOnceWith("quit");
  });

  it("restarts after an explicitly requested installation", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(await manager.install(() => () => undefined)).toBe(true);
    expect(candidate.install).toHaveBeenCalledOnce();
    expect(candidate.activate).toHaveBeenCalledExactlyOnceWith("restart");
  });

  it("allows automatic installation of a manually downloaded patch", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => false);
    await manager.download();

    expect(manager.isAutomaticPatchReady()).toBe(true);

    expect(
      await manager.install(
        () => () => undefined,
        true,
        () => true,
      ),
    ).toBe(true);

    expect(candidate.install).toHaveBeenCalledOnce();
    expect(candidate.activate).toHaveBeenCalledExactlyOnceWith("quit");
  });

  it("retries activation without installing the update again", async () => {
    const candidate = createCandidate("0.1.6");
    vi.mocked(candidate.activate)
      .mockRejectedValueOnce(new Error("IPC response interrupted"))
      .mockResolvedValueOnce();
    const manager = createUpdateManager({ check: () => Promise.resolve(candidate) });

    await manager.check(() => true);

    expect(await manager.install(() => () => undefined)).toBe(false);
    expect(manager.getSnapshot()).toMatchObject({ status: "installed", activationPending: true });
    expect(await manager.retryActivation()).toBe(true);
    expect(candidate.install).toHaveBeenCalledOnce();
    expect(candidate.activate).toHaveBeenCalledTimes(2);
    expect(manager.getSnapshot()).toMatchObject({ status: "installed" });
  });
});
