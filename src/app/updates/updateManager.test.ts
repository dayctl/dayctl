import { describe, expect, it, vi } from "vitest";

import { createUpdateManager } from "./updateManager";
import type { UpdateCandidate } from "./update.types";

function createCandidate(version: string): UpdateCandidate {
  return {
    currentVersion: "0.1.5",
    version,
    notes: null,
    download: vi.fn(() => Promise.resolve()),
    install: vi.fn(() => Promise.resolve()),
    activate: vi.fn(() => Promise.resolve()),
    dispose: vi.fn(() => Promise.resolve()),
  };
}

describe("updateManager", () => {
  it("reports when no update is available", async () => {
    const manager = createUpdateManager({
      check: () => Promise.resolve(null),
    });

    await manager.check(() => true);

    expect(manager.getSnapshot()).toEqual({
      status: "upToDate",
    });
  });

  it("downloads patches automatically", async () => {
    const candidate = createCandidate("0.1.6");

    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(candidate.download).toHaveBeenCalledOnce();
    expect(candidate.install).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it.each(["0.2.0", "1.0.0"])("requires approval for %s", async (version) => {
    const candidate = createCandidate(version);

    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(candidate.download).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("available");

    await manager.download();

    expect(candidate.download).toHaveBeenCalledOnce();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it("respects disabled automatic patch updates", async () => {
    const candidate = createCandidate("0.1.6");

    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => false);

    expect(candidate.download).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("available");
  });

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

  it("releases unsupported versions", async () => {
    const candidate = createCandidate("0.2.0-beta.1");

    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);

    expect(candidate.dispose).toHaveBeenCalledOnce();
    expect(candidate.download).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("upToDate");
  });

  it("prevents concurrent checks", async () => {
    const check = vi.fn(() => Promise.resolve(null));
    const manager = createUpdateManager({ check });

    await Promise.all([manager.check(() => true), manager.check(() => true)]);

    expect(check).toHaveBeenCalledOnce();
  });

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

  it("preserves an already downloaded update", async () => {
    const candidate = createCandidate("0.1.6");
    const check = vi.fn(() => Promise.resolve(candidate));

    const manager = createUpdateManager({ check });

    await manager.check(() => true);
    await manager.check(() => true);

    expect(check).toHaveBeenCalledOnce();
    expect(candidate.download).toHaveBeenCalledOnce();
  });

  it("notifies subscribers about state changes", async () => {
    const manager = createUpdateManager({
      check: () => Promise.resolve(null),
    });

    const listener = vi.fn();
    const unsubscribe = manager.subscribe(listener);

    await manager.check(() => true);

    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();

    await manager.check(() => true);

    expect(listener).toHaveBeenCalledTimes(2);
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

  it.each(["0.2.0", "1.0.0"])("never installs %s automatically when quitting", async (version) => {
    const candidate = createCandidate(version);
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => true);
    await manager.download();

    const installed = await manager.install(
      () => () => undefined,
      true,
      () => true,
    );

    expect(installed).toBe(false);
    expect(candidate.install).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it("downloads an available patch when automatic updates are enabled", async () => {
    const candidate = createCandidate("0.1.6");
    const check = vi.fn(() => Promise.resolve(candidate));
    const manager = createUpdateManager({ check });

    await manager.check(() => false);

    expect(manager.getSnapshot().status).toBe("available");
    expect(candidate.download).not.toHaveBeenCalled();

    await manager.downloadAutomaticPatch(() => true);

    expect(candidate.download).toHaveBeenCalledOnce();
    expect(check).toHaveBeenCalledOnce();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it("does not download an available patch when automatic updates are disabled", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => false);
    await manager.downloadAutomaticPatch(() => false);

    expect(candidate.download).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("available");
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

  it.each(["0.2.0", "1.0.0"])(
    "does not automatically download %s after enabling automatic patches",
    async (version) => {
      const candidate = createCandidate(version);
      const manager = createUpdateManager({
        check: () => Promise.resolve(candidate),
      });

      await manager.check(() => false);
      await manager.downloadAutomaticPatch(() => true);

      expect(candidate.download).not.toHaveBeenCalled();
      expect(manager.getSnapshot().status).toBe("available");
    },
  );

  it("prevents duplicate downloads when enabling automatic updates repeatedly", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => false);

    await Promise.all([
      manager.downloadAutomaticPatch(() => true),
      manager.downloadAutomaticPatch(() => true),
      manager.downloadAutomaticPatch(() => true),
    ]);

    expect(candidate.download).toHaveBeenCalledOnce();
    expect(manager.getSnapshot().status).toBe("ready");
  });

  it("does not automatically install a downloaded patch after disabling updates", async () => {
    const candidate = createCandidate("0.1.6");
    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => false);
    await manager.downloadAutomaticPatch(() => true);

    expect(
      await manager.install(
        () => () => undefined,
        true,
        () => false,
      ),
    ).toBe(false);

    expect(candidate.install).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("ready");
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
