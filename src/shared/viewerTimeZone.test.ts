// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useViewerTimeZone } from "./viewerTimeZone";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("re-reads the system time zone when the window regains focus", () => {
  const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
  zone.mockReturnValue({ timeZone: "Europe/Prague" } as Intl.ResolvedDateTimeFormatOptions);
  const { result } = renderHook(() => useViewerTimeZone());
  expect(result.current).toBe("Europe/Prague");

  zone.mockReturnValue({ timeZone: "America/Los_Angeles" } as Intl.ResolvedDateTimeFormatOptions);
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });

  expect(result.current).toBe("America/Los_Angeles");
});
