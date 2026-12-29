import type { Page } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";
import type { FixtureBridge } from "./overlapBridge";
import type { FixtureEvent } from "./overlapEvents";

interface ScaledWindowOptions {
  events: FixtureEvent[];
  width?: number;
  height?: number;
  preferences?: Record<string, string | boolean | number>;
}

export async function openScaledWindow(
  page: Page,
  { events, width = 1280, height = 800, preferences = {} }: ScaledWindowOptions,
) {
  await page.setViewportSize({ width, height });
  await page.exposeFunction("scaleWindow", (percent: number) =>
    page.setViewportSize({
      width: Math.round((width * 100) / percent),
      height: Math.round((height * 100) / percent),
    }),
  );
  await page.addInitScript(() => {
    const host = window as unknown as {
      fixture?: FixtureBridge;
      scaleWindow: (percent: number) => Promise<void>;
    };
    document.addEventListener(
      "readystatechange",
      () => {
        if (host.fixture)
          host.fixture.handlers.set_interface_scale = ({ percent }: { percent: number }) =>
            host.scaleWindow(percent);
      },
      { once: true },
    );
  });
  await openOverlapCalendar(page, events, {
    vimEnabled: false,
    realTimeProfiling: true,
    preferences: preferences as Record<string, string | boolean>,
  });
}

export function findOverflow(page: Page) {
  return page.evaluate(() => {
    const { clientWidth, clientHeight } = document.documentElement;
    const outside = [
      ...document.querySelectorAll<HTMLElement>(
        "button, input, textarea, select, [role=switch], [role=combobox], [role=dialog]",
      ),
    ].filter((element) => {
      if (element.closest("[aria-hidden=true], [inert], [data-pager-page], .sr-only")) return false;
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
        return false;
      }
      const { left, right, width } = element.getBoundingClientRect();
      return width > 0 && (left < -1 || right > clientWidth + 1);
    });

    return {
      page:
        document.documentElement.scrollWidth > clientWidth ||
        document.documentElement.scrollHeight > clientHeight,
      outside: outside.map((element) => element.getAttribute("aria-label") ?? element.className),
    };
  });
}
