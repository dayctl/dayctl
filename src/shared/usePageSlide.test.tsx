import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { usePageSlide } from "./usePageSlide";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("cancels the active slide when motion is disabled", () => {
  const cancel = vi.fn();
  const animate = vi.fn(() => ({ cancel }) as unknown as Animation);
  const element = document.createElement("div");
  element.animate = animate;
  const media = {
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal("matchMedia", () => media);

  const hook = renderHook(({ page, motion }) => usePageSlide({ current: element }, page, motion), {
    initialProps: { page: 0, motion: true },
  });

  hook.rerender({ page: 1, motion: true });
  expect(animate).toHaveBeenCalledTimes(1);

  hook.rerender({ page: 1, motion: false });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(media.removeEventListener).toHaveBeenCalledTimes(1);
});
