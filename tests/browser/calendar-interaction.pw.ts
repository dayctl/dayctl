import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";
import type { FixtureEvent } from "./overlapFixture";

const EVENTS: FixtureEvent[] = [
  { id: "past", title: "Past", day: "2026-01-05", start: "06:00", end: "07:30" },
  { id: "main", title: "Planning", day: "2026-01-06", start: "10:00", end: "12:00" },
  { id: "short", title: "Standup", day: "2026-01-07", start: "10:00", end: "10:15" },
];

const overlay = (page: Page) => page.locator(".calendar-drag-overlay");
const preview = (page: Page) => page.locator(".time-grid__drag-preview");

async function lift(page: Page, event: Locator, edge: "body" | "end" = "body") {
  await event.scrollIntoViewIfNeeded();
  const box = (await event.boundingBox())!;
  const grab = {
    x: box.x + box.width / 2,
    y: edge === "end" ? box.y + box.height - 2 : box.y + Math.min(24, box.height / 2),
  };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  return { box, grab };
}

const STYLES = [
  { style: "soft", start: "3px", end: "0px", filled: true },
  { style: "solid", start: "0px", end: "0px", filled: true },
  { style: "outline", start: "1px", end: "1px", filled: true },
  { style: "minimal", start: "2px", end: "0px", filled: false },
  { style: "classic", start: "0px", end: "0px", filled: true },
];

for (const { style, start, end, filled } of STYLES) {
  test(`${style} events render their own edge, outline and fill`, async ({ page }) => {
    await openOverlapCalendar(page, EVENTS, {
      vimEnabled: false,
      preferences: { eventStyle: style },
    });
    const rendered = await eventBlock(page, "main").evaluate((element) => {
      const styles = getComputedStyle(element);
      const probe = document.createElement("i");
      probe.style.color = "var(--background)";
      document.body.append(probe);
      const canvas = getComputedStyle(probe).color;
      probe.remove();
      return {
        start: styles.borderInlineStartWidth,
        end: styles.borderInlineEndWidth,
        edge: styles.borderInlineStartColor,
        fill: styles.backgroundColor,
        canvas,
      };
    });

    expect(rendered.start).toBe(start);
    expect(rendered.end).toBe(end);
    if (start !== "0px") expect(rendered.edge).not.toBe(rendered.fill);
    const fill = await page.evaluate(
      ([first, second]) => {
        const context = document.createElement("canvas").getContext("2d", {
          willReadFrequently: true,
        })!;
        return [first, second].map((color) => {
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          return context.getImageData(0, 0, 1, 1).data.join();
        });
      },
      [rendered.fill, rendered.canvas],
    );
    expect(fill[0] !== fill[1]).toBe(filled);
  });
}

test("events show their time when it fits and past events are dimmed on request", async ({
  page,
}) => {
  await openOverlapCalendar(page, EVENTS, {
    vimEnabled: false,
    preferences: { dimPastEvents: true },
  });

  await expect(eventBlock(page, "main").getByText("10:00 – 12:00")).toBeVisible();
  await expect(eventBlock(page, "short").getByText("10:00 – 10:15")).toBeHidden();
  await expect(eventBlock(page, "past")).toHaveAttribute("data-past", /.*/);
  await expect(eventBlock(page, "main")).not.toHaveAttribute("data-past", /.*/);
});

test(
  "a dragged event has one preview, live times and settles without a duplicate",
  { tag: "@smoke" },
  async ({ page }) => {
    await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
    const event = eventBlock(page, "main");
    const { box, grab } = await lift(page, event);
    await page.mouse.move(grab.x + box.width, grab.y + 64, { steps: 8 });

    await expect(overlay(page)).toHaveCount(1);
    await expect(overlay(page)).toContainText("11:00 – 13:00");
    await expect(preview(page)).toHaveCount(1);
    await page.mouse.up();

    await expect(preview(page)).toHaveCount(0);
    await expect(overlay(page)).toHaveCount(0);
    await expect(page.locator("[data-settling], [data-drag-source]")).toHaveCount(0);
    await expect(event).toHaveCount(1);
    await expect(event).toContainText("11:00 – 13:00");
    expect((await event.boundingBox())!.x).toBeCloseTo(box.x + box.width + 4, -1);
  },
);

test("Escape returns a dragged event to its place", { tag: "@smoke" }, async ({ page }) => {
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
  const event = eventBlock(page, "main");
  const { box, grab } = await lift(page, event);
  await page.mouse.move(grab.x + 200, grab.y + 90, { steps: 6 });
  await page.keyboard.press("Escape");
  await page.mouse.up();

  await expect(overlay(page)).toHaveCount(0);
  await expect(preview(page)).toHaveCount(0);
  expect(await event.boundingBox()).toEqual(box);
  await expect(event).toContainText("10:00 – 12:00");
});

test("resizing follows the pointer between snap positions", { tag: "@smoke" }, async ({ page }) => {
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
  const event = eventBlock(page, "main");
  const { box, grab } = await lift(page, event, "end");
  await page.mouse.move(grab.x, grab.y + 64, { steps: 8 });
  await expect(preview(page)).toContainText("10:00 – 13:00");
  await expect(preview(page)).toContainText("3h");
  await page.mouse.move(grab.x, grab.y + 69);
  await expect
    .poll(async () => Math.abs((await preview(page).boundingBox())!.height - box.height - 69))
    .toBeLessThan(4);
  await page.mouse.up();

  await expect(event).toContainText("10:00 – 13:00");
  await expect
    .poll(async () => (await event.boundingBox())!.height - box.height)
    .toBeCloseTo(64, 0);
});

test("a drag follows the pointer and updates its preview only at snap positions", async ({
  page,
}) => {
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
  const { grab } = await lift(page, eventBlock(page, "main"));
  await page.mouse.move(grab.x, grab.y + 66, { steps: 8 });
  await expect(preview(page)).toContainText("11:00 – 13:00");

  await preview(page).evaluate((element) => {
    const labels: string[] = [];
    const read = () => /\d\d:\d\d – \d\d:\d\d/.exec(element.textContent)?.[0] ?? "";
    new MutationObserver(() => labels.push(read())).observe(element, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
    Object.assign(window, { previewLabels: labels });
  });
  const labels = () =>
    page.evaluate(() => (window as unknown as { previewLabels: string[] }).previewLabels);
  const overlayTop = async () => (await overlay(page).boundingBox())!.y;
  const lifted = await overlayTop();

  for (let step = 0; step < 40; step++) {
    await page.mouse.move(grab.x + (step % 5), grab.y + 65 + (step % 3));
  }
  await page.mouse.move(grab.x, grab.y + 68);
  await expect.poll(async () => (await overlayTop()) - lifted).toBeCloseTo(2, 0);
  expect(await labels()).toEqual([]);

  await page.mouse.move(grab.x, grab.y + 66 + 32, { steps: 32 });
  await expect(preview(page)).toContainText("11:30 – 13:30");
  expect([...new Set(await labels())]).toEqual(["11:15 – 13:15", "11:30 – 13:30"]);
  await page.mouse.up();
});

test("a dragged month event moves to the pointed day", { tag: "@smoke" }, async ({ page }) => {
  await openOverlapCalendar(page, EVENTS, {
    view: "month",
    vimEnabled: false,
    realTimeProfiling: true,
  });
  const event = eventBlock(page, "main");
  await lift(page, event);
  const target = page.locator('[data-pager-current] [data-gesture="day"][data-date="2026-01-15"]');
  const cell = (await target.boundingBox())!;
  await page.mouse.move(cell.x + cell.width / 2, cell.y + cell.height / 2, { steps: 8 });
  await expect(overlay(page)).toHaveCount(1);
  await page.mouse.up();

  await expect(overlay(page)).toHaveCount(0);
  const moved = (await event.boundingBox())!;
  expect(moved.x).toBeGreaterThanOrEqual(cell.x);
  expect(moved.y).toBeGreaterThan(cell.y);
});

test("the view switch changes views directly", async ({ page }) => {
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false });
  const toolbar = page.getByRole("group", { name: "Calendar view" });

  await toolbar.getByRole("button", { name: "Month" }).click();
  await expect(page.locator("[data-pager-current] .month-view__day").first()).toBeVisible();
  await toolbar.getByRole("button", { name: "Day" }).click();
  await expect(page.locator("[data-pager-current] .time-grid__days").first()).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "Day" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("the mini calendar selection stays on the selected day after the month changes", async ({
  page,
}) => {
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
  for (let week = 0; week < 4; week++) {
    await page.getByRole("button", { name: /^Next/ }).last().click();
  }
  const grid = page.locator(".mini-calendar__grid");
  await expect(page.getByRole("region", { name: "Mini calendar" })).toBeVisible();
  await expect
    .poll(async () => {
      const selected = (await grid.locator('[aria-pressed="true"]').boundingBox())!;
      const indicator = (await grid.locator(".ds-navigation-indicator").boundingBox())!;
      return Math.max(Math.abs(indicator.x - selected.x), Math.abs(indicator.y - selected.y));
    })
    .toBeLessThan(1.5);
});

test("reduced motion removes interaction animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
  const { grab } = await lift(page, eventBlock(page, "main"));
  await page.mouse.move(grab.x, grab.y + 64, { steps: 6 });
  await page.mouse.up();

  expect(await page.locator(".calendar-drag-overlay, [data-settling]").count()).toBe(0);
  await page.getByRole("button", { name: "New event" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New event" });
  await expect(dialog).toBeVisible();
  const motion = await dialog.evaluate((element) => {
    const { animationDuration, transitionDuration } = getComputedStyle(element);

    return {
      css: Math.max(
        ...`${animationDuration},${transitionDuration}`
          .split(",")
          .map((value) => parseFloat(value)),
      ),
      running: element
        .getAnimations()
        .map((animation) => Number(animation.effect?.getComputedTiming().endTime))
        .filter((duration) => duration > 0.01),
    };
  });

  expect(motion.css).toBeLessThanOrEqual(0.00001);
  expect(motion.running).toEqual([]);
});
