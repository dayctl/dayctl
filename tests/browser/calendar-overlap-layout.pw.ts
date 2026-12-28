import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";
import { eventBlock, openOverlapCalendar } from "./overlapFixture";
import { OVERLAP_WEEK } from "./overlapEvents";
import {
  ids,
  desktop,
  narrow,
  box,
  exposedPoint,
  hitTarget,
  selected,
  dense,
  frontEvent,
  hover,
} from "./calendarOverlapFixture";

async function paint(locator: Locator) {
  return locator.evaluate((element) => {
    const layer = element.parentElement!;

    return {
      level: Number(getComputedStyle(layer).zIndex),
      shadow: getComputedStyle(element).boxShadow,
      transition: parseFloat(getComputedStyle(element).transitionDuration),
    };
  });
}

for (const viewport of [desktop, narrow]) {
  test(`overlapping events stay inside their day and stay reachable at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openOverlapCalendar(page);

    for (const id of ids) {
      const block = eventBlock(page, id);
      const bounds = await box(block);
      const column = await box(
        block.locator('xpath=ancestor::*[contains(@class, "time-grid__events")]'),
      );

      expect(bounds.x).toBeGreaterThanOrEqual(column.x - 0.5);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(column.x + column.width + 0.5);
      expect(await hitTarget(page, await exposedPoint(page, id, 12))).toBe(`event:${id}`);

      for (const handle of await page
        .locator(`[data-pager-current] [data-gesture="resize"][data-event-id="${id}"]`)
        .all()) {
        const handleBounds = await handle.evaluate((element) => ({
          left: element.style.left,
          width: element.style.width,
        }));
        const eventStyle = await block.evaluate((element) => ({
          left: element.style.left,
          width: element.style.width,
        }));
        expect(handleBounds).toEqual(eventStyle);
      }
    }
  });
}

test("events share width by partial overlap instead of side-by-side columns", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const [first, second, alone] = await Promise.all(
    ["partial-a", "partial-b", "alone"].map((id) => box(eventBlock(page, id))),
  );

  expect(second.x).toBeLessThan(first.x + first.width - 10);
  expect(first.width).toBeGreaterThan(alone.width * 0.6);
  expect(second.width).toBeCloseTo(first.width, 0);
});

test("selection raises an event and double-click opens that event", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const outer = await box(eventBlock(page, "outer"));
  const inner = await box(eventBlock(page, "inner"));
  const shared = { x: inner.x + 5, y: inner.y + 5 };

  expect(shared.x).toBeLessThan(outer.x + outer.width);
  expect(await hitTarget(page, shared)).toBe("event:inner");

  await page.mouse.move(shared.x, shared.y);
  expect(await hitTarget(page, shared)).toBe("event:inner");

  const point = await exposedPoint(page, "outer");
  await page.mouse.click(point.x, point.y);
  await expect(eventBlock(page, "outer")).toHaveAttribute("aria-pressed", "true");
  expect(await selected(page)).toEqual(["outer"]);
  await page.keyboard.press("Escape");
  expect(await hitTarget(page, shared)).toBe("event:outer");

  const covered = await exposedPoint(page, "same-2");
  await page.mouse.dblclick(covered.x, covered.y);
  await expect(page.getByRole("dialog").getByLabel("Event title")).toHaveValue("Budget");
});

test("every overlapping event gets a readable keyboard hint", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);
  await page.keyboard.press("f");

  const hints = page.locator("[data-pager-current] [data-event-hint]");
  await expect(hints).toHaveCount(ids.length);

  for (const hint of await hints.all()) {
    const bounds = await box(hint);
    const owner = await hint.evaluate((element) =>
      element.closest<HTMLElement>("[data-event-id]")!.getAttribute("data-event-id"),
    );
    const point = { x: bounds.x + 3, y: bounds.y + bounds.height / 2 };
    expect(await hitTarget(page, point)).toBe(`event:${owner}`);
  }
});

for (const viewport of [desktop, narrow]) {
  test(`hovering brings each of five concurrent events forward at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openOverlapCalendar(page);

    for (const id of [...dense, ...[...dense].reverse()]) {
      await hover(page, id);
      await expect.poll(() => frontEvent(page, id)).toBe(`event:${id}`);
      expect((await paint(eventBlock(page, id))).level).toBeGreaterThan(5);
    }

    await expect
      .poll(async () => (await paint(eventBlock(page, "same-0"))).shadow)
      .not.toBe("none");
    expect(await selected(page)).toEqual([]);
  });
}

for (const [name, reducedMotion, animationsEnabled] of [
  ["animations off", "no-preference", false],
  ["system reduced motion", "reduce", true],
] as const) {
  test(`stacking works without animated feedback with ${name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize(desktop);
    await openOverlapCalendar(page, OVERLAP_WEEK, { animationsEnabled });

    await hover(page, "same-2");

    await expect.poll(() => frontEvent(page, "same-2")).toBe("event:same-2");
    const state = await paint(eventBlock(page, "same-2"));
    expect(state.shadow).not.toBe("none");
    expect(state.transition).toBeLessThanOrEqual(0.00001);
  });
}

test("the depth change is animated briefly by default and Settings turns motion off", async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);
  const duration = () => paint(eventBlock(page, "same-0")).then((state) => state.transition);

  expect(await duration()).toBeCloseTo(0.1);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  const motion = page
    .getByRole("group", { name: "Animations" })
    .getByRole("button", { name: "Off", exact: true });
  await motion.click();

  await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  expect(await duration()).toBeLessThanOrEqual(0.00001);
  await page.keyboard.press("Escape");
  await expect(motion).toBeHidden();
});
