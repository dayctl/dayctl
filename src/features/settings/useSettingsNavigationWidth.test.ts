// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";

import {
  SETTINGS_NAVIGATION_WIDTH,
  useSettingsNavigationWidth,
} from "./useSettingsNavigationWidth";

beforeEach(() => localStorage.clear());

it("clamps the navigation width and restores it", () => {
  const first = renderHook(() => useSettingsNavigationWidth());
  act(() => first.result.current[1](9999));
  expect(first.result.current[0]).toBe(SETTINGS_NAVIGATION_WIDTH.max);
  first.unmount();

  expect(renderHook(() => useSettingsNavigationWidth()).result.current[0]).toBe(
    SETTINGS_NAVIGATION_WIDTH.max,
  );
});
