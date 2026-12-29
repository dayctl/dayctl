// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { applyTheme, resolveThemeFamily } from "./applyTheme";

function matchMedia(dark: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: dark && query.includes("dark"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.themeFamily;
});

it("uses the light theme for an explicit light appearance", () => {
  expect(resolveThemeFamily("nord", "dracula", "light")).toBe("nord");
});

it("uses the dark theme for an explicit dark appearance", () => {
  expect(resolveThemeFamily("nord", "dracula", "dark")).toBe("dracula");
});

it("follows the system color scheme when the appearance is system", () => {
  matchMedia(true);
  expect(resolveThemeFamily("nord", "dracula", "system")).toBe("dracula");

  matchMedia(false);
  expect(resolveThemeFamily("nord", "dracula", "system")).toBe("nord");
});

it("falls back to the default theme for an unknown id", () => {
  expect(resolveThemeFamily("missing", "missing", "light")).toBe("default");
});

it("writes the resolved family to the document and stops listening on cleanup", () => {
  const remove = vi.fn();

  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: remove,
  }));

  const stop = applyTheme("nord", "dracula", "system");

  expect(document.documentElement.dataset.themeFamily).toBe("dracula");

  stop();
  expect(remove).toHaveBeenCalled();
});
