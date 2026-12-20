import { afterEach, expect, it, vi } from "vitest";

import { isMotionEnabled } from "./motion";

afterEach(() => {
  delete document.documentElement.dataset.motion;
  vi.unstubAllGlobals();
});

it.each([
  ["on", false, true],
  ["off", false, false],
  ["on", true, true],
  ["system", true, false],
  ["system", false, true],
  ["off", true, false],
])("with data-motion %s and reduced motion %s is %s", (motion, reduced, expected) => {
  document.documentElement.dataset.motion = motion;
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));

  expect(isMotionEnabled()).toBe(expected);
});
