import { expect, test } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";
import { narrow, box, exposedPoint, hitTarget } from "./calendarOverlapFixture";

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: narrow });

  test("long-press opens the menu of the covered event and resize raises its handles", async ({
    page,
  }) => {
    await openOverlapCalendar(page);
    const point = await exposedPoint(page, "partial-a");

    await page.evaluate(({ x, y }) => {
      document.elementFromPoint(x, y)!.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          clientX: x,
          clientY: y,
        }),
      );
    }, point);
    await page.clock.runFor(600);
    await page.evaluate(({ x, y }) => {
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          clientX: x,
          clientY: y,
        }),
      );
    }, point);

    await expect(page.locator("[data-hovered]")).toHaveCount(0);
    await page.getByRole("menuitem", { name: /resize/i }).click();

    const covered = await box(eventBlock(page, "partial-a"));
    const bottom = { x: covered.x + covered.width / 2, y: covered.y + covered.height };
    expect(await hitTarget(page, bottom)).toBe("resize:partial-a");
  });
});
