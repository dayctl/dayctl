import { describe, expect, it, vi } from "vitest";
import { createUpdateManager } from "./updateManager";

import { createCandidate } from "./updateManager.testSupport";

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
});
