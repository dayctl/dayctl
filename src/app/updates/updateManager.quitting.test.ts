import { describe, expect, it, vi } from "vitest";
import { createUpdateManager } from "./updateManager";

import { createCandidate } from "./updateManager.testSupport";

describe("updateManager", () => {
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
});
