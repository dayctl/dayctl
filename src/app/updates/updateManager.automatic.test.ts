import { describe, expect, it } from "vitest";
import { createUpdateManager } from "./updateManager";

import { createCandidate } from "./updateManager.testSupport";

describe("updateManager", () => {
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

  it("respects disabled automatic patch updates", async () => {
    const candidate = createCandidate("0.1.6");

    const manager = createUpdateManager({
      check: () => Promise.resolve(candidate),
    });

    await manager.check(() => false);

    expect(candidate.download).not.toHaveBeenCalled();
    expect(manager.getSnapshot().status).toBe("available");
  });
});
