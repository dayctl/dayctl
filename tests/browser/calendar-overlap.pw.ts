import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { eventBlock, OVERLAP_WEEK, openOverlapCalendar } from "./overlapFixture";

const ids = OVERLAP_WEEK.map((item) => item.id);
const desktop = { width: 1280, height: 850 };
const narrow = { width: 390, height: 844 };

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  return bounds!;
}

async function exposedPoint(page: Page, id: string, y = 30) {
  const bounds = await box(eventBlock(page, id));
  return { x: bounds.x + 3, y: bounds.y + y };
}

function hitTarget(page: Page, point: { x: number; y: number }) {
  return page.evaluate(({ x, y }) => {
    const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-event-id]");
    return hit ? `${hit.dataset.gesture}:${hit.dataset.eventId}` : null;
  }, point);
}

const times = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-pager-current] button[data-event-id]")]
      .map((element) => `${element.dataset.eventId} ${element.getAttribute("aria-label")}`)
      .sort(),
  );

const selected = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '[data-pager-current] button[data-gesture="event"][data-selected="true"]',
      ),
    ].map((element) => element.dataset.eventId),
  );

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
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

test("background resize handles do not intercept foreground events", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const covered = await box(eventBlock(page, "partial-a"));
  const front = await box(eventBlock(page, "partial-b"));
  const underFront = { x: front.x + 10, y: covered.y + covered.height };

  expect(await hitTarget(page, underFront)).toBe("event:partial-b");

  const handle = { x: covered.x + 5, y: covered.y + covered.height };
  expect(await hitTarget(page, handle)).toBe("resize:partial-a");

  const hour = covered.height / 2;
  const before = await times(page);
  await drag(page, handle, { x: handle.x, y: handle.y + hour });

  await expect(eventBlock(page, "partial-a")).toHaveAttribute("aria-label", /09:00 to 12:00/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
});

test("moving an event into a dense group changes only that event", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const source = await box(eventBlock(page, "alone"));
  const target = await box(eventBlock(page, "same-2"));
  const before = await times(page);
  const grab = { x: source.x + 40, y: source.y + 10 };

  await drag(page, grab, { x: target.x + 3, y: target.y + 10 });

  await expect(eventBlock(page, "alone")).toHaveAttribute("data-date", "2026-01-06");
  await expect(eventBlock(page, "alone")).toHaveAttribute("aria-label", /09:00 to 10:00/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
  expect((await selected(page)).filter((id) => id !== "alone")).toEqual([]);
});

const dense = ["same-0", "same-1", "same-2", "same-3", "same-4"];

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

async function frontEvent(page: Page, id: string) {
  const bounds = await box(eventBlock(page, id));
  return hitTarget(page, { x: bounds.x + bounds.width - 3, y: bounds.y + 30 });
}

async function hover(page: Page, id: string) {
  await (await eventBlock(page, id).elementHandle()).waitForElementState("stable");
  const point = await exposedPoint(page, id);
  await page.mouse.move(point.x, point.y);
}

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

test("a resting or sweeping pointer never makes the stacking oscillate", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);
  await page.evaluate(() => {
    const changes: string[] = [];
    new MutationObserver((records) => {
      for (const record of records) {
        const layer = record.target as HTMLElement;
        if (layer.dataset.hovered) {
          changes.push(layer.querySelector<HTMLElement>("[data-event-id]")!.dataset.eventId!);
        }
      }
    }).observe(document.body, { subtree: true, attributeFilter: ["data-hovered"] });
    Object.assign(window, { changes });
  });
  const changes = () => page.evaluate(() => (window as unknown as { changes: string[] }).changes);

  const first = await exposedPoint(page, "same-0");
  const last = await exposedPoint(page, "same-4");
  await page.mouse.move(first.x, first.y);
  await page.mouse.move(last.x, last.y, { steps: 40 });
  expect(await changes()).toEqual(dense);

  for (let index = 0; index < 5; index += 1) {
    await page.mouse.move(last.x + (index % 2), last.y);
  }
  expect(await changes()).toEqual(dense);
});

test("leaving the group restores the selection, which never blocks its neighbours", async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const interview = await exposedPoint(page, "same-1");
  await page.mouse.click(interview.x, interview.y);
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual(["same-1"]);

  await hover(page, "same-2");
  expect(await frontEvent(page, "same-2")).toBe("event:same-2");
  expect(await selected(page)).toEqual(["same-1"]);

  await page.mouse.move(5, 5);
  await expect.poll(() => frontEvent(page, "same-1")).toBe("event:same-1");
  await expect(page.locator("[data-hovered]")).toHaveCount(0);

  const budget = await exposedPoint(page, "same-2");
  await page.mouse.dblclick(budget.x, budget.y);
  await expect(page.getByRole("dialog").getByLabel("Event title")).toHaveValue("Budget");
});

test("an event covered by the selection can be dragged without moving another", async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const interview = await exposedPoint(page, "same-1");
  await page.mouse.click(interview.x, interview.y);
  await page.keyboard.press("Escape");
  const before = await times(page);
  const budget = await exposedPoint(page, "same-2");
  const hourHeight = (await box(eventBlock(page, "alone"))).height;

  await drag(page, budget, { x: budget.x, y: budget.y + hourHeight * 2 });

  await expect(eventBlock(page, "same-2")).toHaveAttribute("aria-label", /11:00 to 12:30/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
});

test("keyboard hints and focus reach every event while another is raised", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const interview = await exposedPoint(page, "same-1");
  await page.mouse.click(interview.x, interview.y);
  await page.keyboard.press("Escape");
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

  await page.keyboard.press("Escape");
  await hover(page, "same-3");
  await page.keyboard.press("Shift");
  await eventBlock(page, "same-0").focus();
  expect(
    await eventBlock(page, "same-0").evaluate((element) => element.matches(":focus-visible")),
  ).toBe(true);
  await expect.poll(() => frontEvent(page, "same-0")).toBe("event:same-0");
});

test("resizing a raised event changes only that event and keeps it in front", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  await hover(page, "same-2");
  const bounds = await box(eventBlock(page, "same-2"));
  const handle = { x: bounds.x + bounds.width - 5, y: bounds.y + bounds.height };
  const before = await times(page);
  const hourHeight = (await box(eventBlock(page, "alone"))).height;

  await page.mouse.move(handle.x, handle.y);
  expect(await hitTarget(page, handle)).toBe("resize:same-2");
  await drag(page, handle, { x: handle.x, y: handle.y + hourHeight });

  await expect(eventBlock(page, "same-2")).toHaveAttribute("aria-label", /09:00 to 11:30/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
});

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
