import { describe, expect, it, vi } from "vitest";

import type { UpdateCandidate } from "./update.types";
import { createUpdateManager } from "./updateManager";
import { createUpdateQuitController } from "./updateQuitController";

function candidate(version: string): UpdateCandidate {
  return {
    currentVersion: "0.2.6",
    version,
    notes: null,
    download: vi.fn(() => Promise.resolve()),
    install: vi.fn(() => Promise.resolve()),
    activate: vi.fn(() => Promise.resolve()),
    dispose: vi.fn(() => Promise.resolve()),
  };
}

function setup(version = "0.2.7") {
  const update = candidate(version);

  const manager = createUpdateManager({
    check: () => Promise.resolve(update),
  });

  const quit = vi.fn(() => Promise.resolve());
  const controller = createUpdateQuitController(manager, quit);

  const options = {
    supported: true,
    automaticPatchUpdates: () => true,
    acquireLock: () => () => undefined,
  };

  return { update, manager, quit, controller, options };
}

describe("updateQuitController", () => {
  it("quits normally without an available update", async () => {
    const { quit, controller, options } = setup();

    await controller.request(options);

    expect(quit).toHaveBeenCalledOnce();
  });

  it("installs an automatic patch instead of performing a second quit", async () => {
    const { update, manager, quit, controller, options } = setup();

    await manager.check(() => true);
    await controller.request(options);

    expect(update.install).toHaveBeenCalledOnce();
    expect(update.activate).toHaveBeenCalledExactlyOnceWith("quit");
    expect(quit).not.toHaveBeenCalled();
  });

  it("deduplicates concurrent quit requests", async () => {
    const { update, manager, quit, controller, options } = setup();

    await manager.check(() => true);

    await Promise.all([
      controller.request(options),
      controller.request(options),
      controller.request(options),
    ]);

    expect(update.install).toHaveBeenCalledOnce();
    expect(quit).not.toHaveBeenCalled();
  });

  it.each(["0.3.0", "1.0.0"])("quits without installing %s", async (version) => {
    const { update, manager, quit, controller, options } = setup(version);

    await manager.check(() => true);
    await manager.download();
    await controller.request(options);

    expect(update.install).not.toHaveBeenCalled();
    expect(quit).toHaveBeenCalledOnce();
  });

  it("quits without installing a disabled automatic patch", async () => {
    const { update, manager, quit, controller, options } = setup();

    await manager.check(() => true);

    await controller.request({
      ...options,
      automaticPatchUpdates: () => false,
    });

    expect(update.install).not.toHaveBeenCalled();
    expect(quit).toHaveBeenCalledOnce();
  });

  it("skips installation when the installation guard denies access", async () => {
    const { update, manager, quit, controller, options } = setup();

    await manager.check(() => true);

    await controller.request({
      ...options,
      acquireLock: () => null,
    });

    expect(update.install).not.toHaveBeenCalled();
    expect(quit).toHaveBeenCalledOnce();
  });

  it("does not interrupt a running manual installation", async () => {
    const { update, manager, quit, controller, options } = setup();

    let finish!: () => void;

    update.install = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    await manager.check(() => true);

    const installation = manager.install(() => () => undefined);

    await controller.request(options);

    expect(quit).not.toHaveBeenCalled();

    finish();
    await installation;
  });

  it("allows retrying a failed quit", async () => {
    const { quit, controller, options } = setup();

    quit.mockRejectedValueOnce(new Error("Quit failed"));

    await controller.request(options);
    expect(controller.isPending()).toBe(false);

    await controller.request(options);
    expect(quit).toHaveBeenCalledTimes(2);
  });

  it("keeps the application open when automatic installation fails", async () => {
    const { update, manager, quit, controller, options } = setup();

    update.install = vi.fn(() => {
      throw new Error("Synchronization is busy");
    });

    await manager.check(() => true);
    await controller.request(options);

    expect(quit).not.toHaveBeenCalled();
    expect(controller.isPending()).toBe(false);
    expect(manager.getSnapshot().status).toBe("error");
  });
});
