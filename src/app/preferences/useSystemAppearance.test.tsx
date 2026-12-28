import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { DEFAULT_PREFERENCES } from "./preferenceDefaults";
import { useAppearanceTokens } from "./useAppearanceTokens";
import { useSystemAppearance } from "./useSystemAppearance";
import type { SystemAppearance } from "../../platform/tauri/systemAppearance";

const native = vi.hoisted(() => ({
  read: vi.fn(),
  notify: null as ((next: unknown) => void) | null,
}));

vi.mock("../../platform/tauri/systemAppearance", () => ({
  tauriSystemAppearance: {
    supported: () => true,
    read: native.read,
    subscribe: (handler: (next: unknown) => void) => {
      native.notify = handler;
      return () => undefined;
    },
  },
}));

it("applies the macOS accent and follows changes", async () => {
  const blue: SystemAppearance = { accent: "#30d158", reduceTransparency: false };
  const { style, dataset } = document.documentElement;
  native.read.mockResolvedValue(blue);
  renderHook(() =>
    useAppearanceTokens({ ...DEFAULT_PREFERENCES, accent: "system" }, useSystemAppearance()),
  );

  expect(style.getPropertyValue("--accent-custom")).toBe("#007aff");
  await waitFor(() => expect(style.getPropertyValue("--accent-custom")).toBe("#30d158"));

  act(() => native.notify?.({ accent: "#ff5257", reduceTransparency: true }));

  expect(style.getPropertyValue("--accent-custom")).toBe("#ff5257");
  expect(dataset.reduceTransparency).toBe("true");
});
