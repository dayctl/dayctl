import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "../browser/overlapFixture";

test("profiles dense month navigation", async ({ page }) => {
  const events = Array.from({ length: 240 }, (_, index) => ({
    id: `profile-${index}`,
    title: `Fixture ${index}`,
    day: "2026-01-05",
    start: `${String(8 + (index % 10)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
    end: `${String(9 + (index % 10)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
  }));
  await openOverlapCalendar(page, events, { view: "month" });
  await expect(page.getByRole("region", { name: "Month calendar" })).toBeVisible();
  const profile = await page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>(".calendar-gestures")!;
    const pager = root.querySelector<HTMLElement>(".month-view__pager")!;
    const pages = [...pager.querySelectorAll<HTMLElement>("[data-pager-page]")];
    const distance = pager.clientWidth * 1.1;
    let mutations = 0;
    let reusedPages = 0;
    let previousPages = [...pages];
    const observer = new MutationObserver((records) => {
      mutations += records.length;
    });
    observer.observe(pager, { childList: true, subtree: true });
    const frames: number[] = [];
    const handlers: number[] = [];
    let previous = performance.now();
    for (let index = 0; index < 24; index += 1) {
      const started = performance.now();
      root.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: distance }),
      );
      handlers.push(performance.now() - started);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => {
          const now = performance.now();
          frames.push(now - previous);
          previous = now;
          resolve();
        }),
      );
      const currentPages = [...pager.querySelectorAll<HTMLElement>("[data-pager-page]")];
      reusedPages += previousPages.filter((node) => currentPages.includes(node)).length;
      previousPages = currentPages;
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    observer.disconnect();
    return {
      handlerMean: handlers.reduce((sum, value) => sum + value, 0) / handlers.length,
      handlerMax: Math.max(...handlers),
      frameMean: frames.reduce((sum, value) => sum + value, 0) / frames.length,
      frameMax: Math.max(...frames),
      mutations,
      pageCount: pager.querySelectorAll("[data-pager-page]").length,
      dayCells: pager.querySelectorAll("[data-pager-page] .month-view__day").length,
      reusedPagesPerPage: reusedPages / frames.length,
    };
  });
  console.info("CALENDAR_PROFILE", JSON.stringify(profile));
  expect(profile.pageCount).toBe(3);
  expect(profile.dayCells).toBeGreaterThanOrEqual(84);
});
