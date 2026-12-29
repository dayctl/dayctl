// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useSidebarLayout } from "./useSidebarLayout";

const native = vi.hoisted(() => ({
  supported: true,
  open: vi.fn<(section?: string) => Promise<void>>(),
}));

vi.mock("../../platform/tauri/settingsWindow", () => ({
  tauriSettingsWindow: { supported: () => native.supported, open: native.open },
}));

beforeEach(() => {
  native.supported = true;
  native.open.mockReset().mockResolvedValue();
});

afterEach(cleanup);

it("opens Settings in its own window without changing the sidebar", async () => {
  const { result } = renderHook(() => useSidebarLayout());
  const before = result.current.layout;

  act(() => result.current.openPanel("settings", "keyboard"));
  await act(() => Promise.resolve());

  expect(native.open).toHaveBeenCalledWith("keyboard");
  expect(result.current.panel).toBe("workspace");
  expect(result.current.layout).toBe(before);
});

it("falls back to the panel when the window is unavailable", async () => {
  native.open.mockRejectedValue(new Error("unavailable"));
  const { result } = renderHook(() => useSidebarLayout());

  act(() => result.current.openPanel("settings", "keyboard"));
  await act(() => Promise.resolve());
  expect(result.current).toMatchObject({ panel: "settings", settingsSection: "keyboard" });

  native.supported = false;
  native.open.mockClear();
  act(() => result.current.closePanel());
  act(() => result.current.openPanel("settings"));
  expect(result.current.panel).toBe("settings");
  expect(native.open).not.toHaveBeenCalled();
});
