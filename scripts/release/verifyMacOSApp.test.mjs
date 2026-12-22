import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { verifyApp } from "./verifyMacOSApp.mjs";

let app;
beforeEach(async () => {
  app = await mkdtemp(join(tmpdir(), "dayctl-app-test-"));
  await mkdir(join(app, "Contents/MacOS"), { recursive: true });
});
afterEach(() => rm(app, { recursive: true, force: true }));

const verify = () => verifyApp(app, "0.2.7", ["arm64"]);
const file = (name) => writeFile(join(app, "Contents/MacOS", name), "binary");

describe("application layout verification", () => {
  it("rejects a missing executable", async () => {
    await expect(verify()).rejects.toThrow("missing, ambiguous");
  });

  it("rejects more than one executable", async () => {
    await file("dayctl");
    await file("other");
    await expect(verify()).rejects.toThrow("missing, ambiguous");
  });

  it("rejects a symlinked executable", async () => {
    await symlink("/bin/sh", join(app, "Contents/MacOS/dayctl"));
    await expect(verify()).rejects.toThrow("not a regular file");
  });

  it("requires the bundled licenses", async () => {
    await file("dayctl");
    await expect(verify()).rejects.toThrow();
  });
});
