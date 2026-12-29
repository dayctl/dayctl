// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { tauriInterfaceScale } from "../../platform/tauri/interfaceScale";
import type { InterfaceScale } from "./preferenceOptions";
import { useInterfaceScale } from "./useInterfaceScale";

const supported = vi.spyOn(tauriInterfaceScale, "supported");
const apply = vi.spyOn(tauriInterfaceScale, "apply").mockResolvedValue();
const { style } = document.documentElement;

afterEach(() => {
  apply.mockClear();
  style.removeProperty("--interface-scale");
});

it("applies the scale to the window at the start and after each change", () => {
  supported.mockReturnValue(true);
  const { rerender } = renderHook(({ scale }) => useInterfaceScale(scale), {
    initialProps: { scale: 125 as InterfaceScale },
  });
  expect(style.getPropertyValue("--interface-scale")).toBe("1.25");

  rerender({ scale: 80 });
  rerender({ scale: 80 });
  expect(apply.mock.calls).toEqual([[125], [80]]);
  expect(style.getPropertyValue("--interface-scale")).toBe("0.8");
});

it("leaves a browser alone", () => {
  supported.mockReturnValue(false);
  renderHook(() => useInterfaceScale(150));

  expect(apply).not.toHaveBeenCalled();
  expect(style.getPropertyValue("--interface-scale")).toBe("");
});
