// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DEFAULT_PREFERENCES } from "./preferenceDefaults";
import type { Preferences } from "./preferenceDefaults";
import { isSidebarTranslucent, useSidebarMaterial } from "./useSidebarMaterial";
import type { SystemAppearance } from "../../platform/tauri/systemAppearance";

const applyToWindow = vi.hoisted(() => vi.fn());

vi.mock("../../platform/tauri/systemAppearance", () => ({
  tauriSystemAppearance: { supported: () => true, applyToWindow },
}));

const SYSTEM: SystemAppearance = { accent: "#007aff", reduceTransparency: false };
const conditions = { system: SYSTEM, increaseContrast: false, theme: "default" };
const material = () => document.documentElement.dataset.sidebarMaterial;

beforeEach(() => {
  applyToWindow.mockReset();
  applyToWindow.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.sidebarMaterial;
});

it("lets Reduce Transparency and a missing native bridge win over every option", () => {
  for (const option of ["automatic", "solid", "translucent"] as const) {
    expect(
      isSidebarTranslucent(option, {
        ...conditions,
        system: { ...SYSTEM, reduceTransparency: true },
      }),
    ).toBe(false);
    expect(isSidebarTranslucent(option, { ...conditions, system: null })).toBe(false);
  }
});

it("is translucent automatically only with the default theme and normal contrast", () => {
  expect(isSidebarTranslucent("automatic", conditions)).toBe(true);
  expect(isSidebarTranslucent("automatic", { ...conditions, theme: "nord" })).toBe(false);
  expect(isSidebarTranslucent("automatic", { ...conditions, increaseContrast: true })).toBe(false);
  expect(isSidebarTranslucent("translucent", { ...conditions, theme: "nord" })).toBe(true);
  expect(isSidebarTranslucent("solid", conditions)).toBe(false);
});

it("follows the color mode and Reduce Transparency while running", async () => {
  const initialProps: { preferences: Preferences; system: SystemAppearance } = {
    preferences: { ...DEFAULT_PREFERENCES, appearance: "dark" },
    system: SYSTEM,
  };
  const { rerender } = renderHook(
    ({ preferences, system }) => useSidebarMaterial(preferences, system),
    { initialProps },
  );

  await waitFor(() => expect(material()).toBe("translucent"));
  expect(applyToWindow).toHaveBeenLastCalledWith("dark", true);

  rerender({ ...initialProps, system: { ...SYSTEM, reduceTransparency: true } });
  expect(material()).toBeUndefined();
  expect(applyToWindow).toHaveBeenLastCalledWith("dark", false);
});

it("stays solid when the native material cannot be applied", async () => {
  applyToWindow.mockRejectedValue(new Error("unsupported"));
  renderHook(() => useSidebarMaterial(DEFAULT_PREFERENCES, SYSTEM));
  await act(() => Promise.resolve());

  expect(material()).toBeUndefined();
});
