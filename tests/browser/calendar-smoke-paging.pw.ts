import { expect, test } from "@playwright/test";

interface PagerState {
  covered: boolean;
  pageCount: number;
  pageDayCounts: number[];
  title?: string | null;
  activeMonth: string | null;
}

test("month navigation stays covered and bounded through sustained direction changes", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript(() => {
    localStorage.setItem(
      "dayctl.preferences.v1",
      JSON.stringify({
        version: 1,
        appearance: "light",
        startupView: "month",
        lastView: "month",
        firstDayOfWeek: "monday",
        timeFormat: "24h",
        dateFormat: "DD.MM.YYYY",
        eventDuration: 60,
        vimEnabled: true,
        visibleHours: { start: 8, end: 18 },
        automaticPatchUpdates: false,
      }),
    );
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Month calendar" })).toBeVisible();
  const initialSelection = await page
    .locator('section[aria-label="Mini calendar"] button[aria-pressed="true"]')
    .getAttribute("aria-label");

  for (const direction of [-1, 1]) {
    const uncoveredStep = await page.evaluate(async (delta) => {
      const rootElement = document.querySelector<HTMLElement>(".calendar-gestures")!;
      const pager = rootElement.querySelector<HTMLElement>(".month-view__pager")!;
      const bounds = pager.getBoundingClientRect();
      const y = bounds.top + bounds.height / 2;
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const covered = () => {
        const intervals = [...pager.querySelectorAll<HTMLElement>(".month-view__day")]
          .map((day) => day.getBoundingClientRect())
          .filter(
            (rect) =>
              rect.top <= y &&
              rect.bottom >= y &&
              rect.right > bounds.left &&
              rect.left < bounds.right,
          )
          .map(
            (rect) =>
              [Math.max(bounds.left, rect.left), Math.min(bounds.right, rect.right)] as const,
          )
          .sort((a, b) => a[0] - b[0]);
        let edge = bounds.left;
        for (const [left, right] of intervals) {
          if (left > edge + 2) return false;
          edge = Math.max(edge, right);
        }
        return edge >= bounds.right - 2;
      };
      for (let index = 0; index < 20; index += 1) {
        rootElement.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: delta * 1000 }),
        );
        await frame();
        if (!covered()) return index;
      }
      const readPager = () => ({
        covered: covered(),
        pageCount: pager.querySelectorAll("[data-pager-page]").length,
        pageDayCounts: [...pager.querySelectorAll<HTMLElement>("[data-pager-page]")].map(
          (page) => page.querySelectorAll(".month-view__day").length,
        ),
        title: document.querySelector(".calendar-toolbar__leading h1")?.textContent,
        activeMonth: (() => {
          const center = bounds.left + bounds.width / 2;

          const activePage = [...pager.querySelectorAll<HTMLElement>("[data-pager-page]")].find(
            (element) => {
              const rect = element.getBoundingClientRect();

              return rect.left <= center && rect.right > center;
            },
          );

          const date = activePage?.dataset.pagerDate;

          return date
            ? new Intl.DateTimeFormat("en", {
                month: "long",
                year: "numeric",
              }).format(new Date(`${date}T00:00`))
            : null;
        })(),
      });
      Object.assign(window, { readPager });
      return null;
    }, direction);
    expect(uncoveredStep).toBeNull();
    await page.clock.runFor(180);
    await expect(async () => {
      const result = await page.evaluate(() =>
        (window as unknown as { readPager: () => PagerState }).readPager(),
      );
      expect(result.covered).toBe(true);
      expect(result.pageCount).toBe(3);
      for (const dayCount of result.pageDayCounts) {
        expect([35, 42]).toContain(dayCount);
      }
      expect(result.title?.trim()).toContain(result.activeMonth);
    }).toPass();
    expect(
      await page
        .locator('section[aria-label="Mini calendar"] button[aria-pressed="true"]')
        .getAttribute("aria-label"),
    ).toBe(initialSelection);
  }
});
