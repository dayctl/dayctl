// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";

import { recordInstalledVersion } from "./updateMemory";

afterEach(() => localStorage.clear());

it("recognizes one upgrade from a release that did not record its version", () => {
  expect(recordInstalledVersion("0.2.8", { version: 1 })).toBe(true);
  expect(recordInstalledVersion("0.2.8", { version: 1 })).toBe(false);
});

it("does not mistake a new installation for an upgrade", () => {
  expect(recordInstalledVersion("0.2.8", null)).toBe(false);
  expect(recordInstalledVersion("0.2.8", { version: 2 })).toBe(false);
});

it("reports later upgrades once and ignores downgrades", () => {
  recordInstalledVersion("0.2.8", null);

  expect(recordInstalledVersion("0.2.9", null)).toBe(true);
  expect(recordInstalledVersion("0.2.9", null)).toBe(false);
  expect(recordInstalledVersion("0.2.8", null)).toBe(false);
});
