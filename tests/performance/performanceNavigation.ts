import { nextFrame } from "./performanceActions";
import type { Page } from "@playwright/test";

export type View = "month" | "week" | "day";
export const VIEWS: View[] = ["month", "week", "day"];

export async function navigateMiniCalendar(page: Page) {
  const next = page.getByRole("button", {
    name: "Next month",
  });

  const previous = page.getByRole("button", {
    name: "Previous month",
  });

  for (let index = 0; index < 6; index += 1) {
    await next.click();
    await nextFrame(page);
  }

  for (let index = 0; index < 6; index += 1) {
    await previous.click();
    await nextFrame(page);
  }
}

export async function switchPanelsAndCollapse(page: Page) {
  for (let index = 0; index < 4; index += 1) {
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();

    await nextFrame(page);

    await page.getByRole("button", { name: "Close settings" }).click();

    await nextFrame(page);

    await page.getByRole("button", { name: "Hide sidebar" }).first().click();

    await nextFrame(page);

    await page.getByRole("button", { name: "Show sidebar" }).click();

    await nextFrame(page);
  }
}

export async function navigateCalendar(page: Page) {
  return page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>(".calendar-gestures");

    if (!root) {
      throw new Error("Calendar gesture root not found");
    }

    const heading = () => document.querySelector("h1")?.textContent ?? "";
    const events = () =>
      root.querySelectorAll('[data-pager-current] [data-gesture="event"]').length;
    const distance = root.clientWidth * 1.1;
    const headings = new Set([heading()]);
    let withEvents = 0;

    for (let index = 0; index < 18; index += 1) {
      const direction = index < 9 ? 1 : -1;

      root.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaX: distance * direction,
        }),
      );

      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      headings.add(heading());

      if (events() > 0) withEvents += 1;
    }

    return { headings: headings.size, stepsWithEvents: withEvents };
  });
}

export async function scrollTimeline(page: Page) {
  return page.evaluate(async () => {
    const scroll = document
      .querySelector("[data-timeline-event]")
      ?.closest<HTMLElement>(".calendar-sidebar__section-content");

    if (!scroll) {
      throw new Error("Timeline scroll container not found");
    }

    const mounted = () => scroll.querySelectorAll("[data-timeline-event]").length;
    const peak = { rows: 0 };
    const span = scroll.scrollHeight - scroll.clientHeight;

    for (let step = 0; step <= 40; step += 1) {
      scroll.scrollTop = (span * step) / 40;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      peak.rows = Math.max(peak.rows, mounted());
    }

    scroll.scrollTop = 0;

    return { scrollSpan: span, peakMountedRows: peak.rows };
  });
}

export async function selectTimelineEvents(page: Page) {
  const rows = page.locator("[data-timeline-event]");
  const count = Math.min(await rows.count(), 6);
  let confirmed = 0;

  for (let index = 0; index < count; index += 1) {
    const id = await rows.nth(index).getAttribute("data-timeline-event");
    const row = page.locator(`[data-timeline-event="${id}"]`);
    const heading = await page.locator("h1").textContent();

    await row.click();
    await nextFrame(page);

    const pressed = await row.getAttribute("aria-pressed");

    if (pressed === "true" || (await page.locator("h1").textContent()) !== heading) {
      confirmed += 1;
    }

    await page.keyboard.press("Escape");
    await nextFrame(page);
  }

  return { selected: count, confirmed };
}
