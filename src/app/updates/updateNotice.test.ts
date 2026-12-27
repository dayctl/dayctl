import { expect, it } from "vitest";

import type { UpdateInfo, UpdateState } from "./update.types";
import { getUpdateNotice, isNoticeDismissed } from "./updateNotice";

const minor: UpdateInfo = { currentVersion: "0.2.8", version: "0.3.0", kind: "minor", notes: null };
const patch: UpdateInfo = { ...minor, version: "0.2.9", kind: "patch" };
const failed = (operation: "check" | "download" | "install", update: UpdateInfo): UpdateState => ({
  status: "error",
  operation,
  reason: "unknown",
  message: "Failed",
  update,
});

it("stays quiet without a known update and after a failed check", () => {
  expect(getUpdateNotice({ status: "upToDate" }, true)).toBeNull();
  expect(getUpdateNotice({ status: "checking" }, true)).toBeNull();
  expect(getUpdateNotice(failed("check", minor), true)).toBeNull();
});

it("downloads automatic patches in the background and announces them once ready", () => {
  expect(getUpdateNotice({ status: "available", update: patch }, true)).toBeNull();
  expect(getUpdateNotice(failed("download", patch), true)).toBeNull();
  expect(getUpdateNotice({ status: "ready", update: patch }, true)).not.toBeNull();
  expect(getUpdateNotice(failed("install", patch), true)).not.toBeNull();
  expect(getUpdateNotice({ status: "available", update: patch }, false)).not.toBeNull();
});

it("keeps a dismissed version hidden until it needs attention again", () => {
  const available = getUpdateNotice({ status: "available", update: minor }, true)!;
  const ready = getUpdateNotice({ status: "ready", update: minor }, true)!;
  const dismissal = { version: "0.3.0", stage: available.stage };

  expect(isNoticeDismissed(available, null)).toBe(false);
  expect(isNoticeDismissed(available, dismissal)).toBe(true);
  expect(isNoticeDismissed(ready, dismissal)).toBe(false);
  expect(isNoticeDismissed(available, { ...dismissal, stage: ready.stage })).toBe(true);
  expect(isNoticeDismissed(available, { ...dismissal, version: "0.2.9" })).toBe(false);
});
