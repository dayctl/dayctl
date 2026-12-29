// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { isMotionEnabled, parseDuration, playMotion, readMotion } from "./motion";

const root = document.documentElement;

afterEach(() => {
  root.removeAttribute("style");
  delete root.dataset.motion;
  vi.unstubAllGlobals();
});

it.each([
  ["220ms", 220],
  [".22s", 220],
  [" 0s ", 0],
  ["0ms", 0],
  ["", 0],
])("reads the duration %j written by the source or the minifier", (value, expected) => {
  expect(parseDuration(value)).toBeCloseTo(expected);
});

it("reads the duration and easing of a role", () => {
  root.style.setProperty("--motion-duration-settle", ".22s");
  root.style.setProperty("--motion-easing-spring", "cubic-bezier(0.34, 1.4, 0.64, 1)");

  expect(readMotion("settle", "spring")).toEqual({
    duration: 220,
    easing: "cubic-bezier(0.34, 1.4, 0.64, 1)",
  });
});

it("plays nothing when motion is off", () => {
  const element = document.createElement("div");
  const animate = vi.fn();
  element.animate = animate;
  root.dataset.motion = "off";

  expect(playMotion(element, [{ opacity: 0 }, {}], "create", "spring")).toBeNull();
  expect(animate).not.toHaveBeenCalled();
});

it.each([
  ["subtle", false, true],
  ["balanced", false, true],
  ["playful", false, true],
  ["off", false, false],
  ["subtle", true, false],
  ["playful", true, false],
  ["off", true, false],
])("with data-motion %s and reduced motion %s is %s", (motion, reduced, expected) => {
  document.documentElement.dataset.motion = motion;
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));

  expect(isMotionEnabled()).toBe(expected);
});
