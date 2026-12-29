// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { applyFont } from "./applyFont";

const root = document.documentElement;
let loads: { font: string; done: () => void; fail: () => void }[] = [];

beforeEach(() => {
  loads = [];
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: {
      load: (font: string) =>
        new Promise<void>((done, reject) => {
          loads.push({ font, done, fail: () => reject(new Error("load")) });
        }),
    },
  });
});

afterEach(() => {
  delete root.dataset.font;
  Reflect.deleteProperty(document, "fonts");
  vi.restoreAllMocks();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

it("applies the first font before anything loads", () => {
  applyFont("inter");

  expect(root.dataset.font).toBe("inter");
  expect(loads).toEqual([]);
});

it("switches once the next font has loaded", async () => {
  applyFont("system");
  applyFont("geist");

  expect(root.dataset.font).toBe("system");
  expect(loads[0].font).toBe('1em "Geist Variable"');
  loads[0].done();
  await settle();
  expect(root.dataset.font).toBe("geist");
});

it("ignores a font that finishes loading after a newer choice", async () => {
  applyFont("system");
  const stale = applyFont("inter");
  stale();
  applyFont("jetbrains-mono");

  loads[1].done();
  await settle();
  loads[0].done();
  await settle();

  expect(root.dataset.font).toBe("jetbrains-mono");
});

it("keeps the choice with its fallback stack when loading fails", async () => {
  applyFont("system");
  applyFont("inter");
  loads[0].fail();
  await settle();

  expect(root.dataset.font).toBe("inter");
});

it("uses the default for an unknown font", () => {
  applyFont("comic");

  expect(root.dataset.font).toBe("system");
});
