import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { EVENTS, lift } from "./calendarInteractionFixture";
import { eventBlock } from "./overlapFixture";
import { findOverflow, openScaledWindow } from "./scaleFixture";
import { openTasks } from "./tasksFixture";

const FITS = { page: false, outside: [] };
const width = (page: Page) => page.evaluate(() => window.innerWidth);
const calls = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { nativeCalls: [string, { percent: number }][] }).nativeCalls
      .filter(([command]) => command === "set_interface_scale")
      .map(([, { percent }]) => percent)
      .filter((percent, index, all) => percent !== all[index - 1]),
  );

for (const interfaceScale of [80, 90, 100, 110, 120, 125, 150]) {
  test(`everything fits and drags land at ${interfaceScale}%`, async ({ page }) => {
    await openScaledWindow(page, { events: EVENTS, preferences: { interfaceScale } });
    await expect.poll(() => width(page)).toBe(Math.round(128_000 / interfaceScale));
    await expect.poll(() => findOverflow(page)).toEqual(FITS);

    const event = eventBlock(page, "main");
    const { box, grab } = await lift(page, event);
    await page.mouse.move(grab.x + box.width, grab.y + 64, { steps: 8 });
    await page.mouse.up();
    await expect(event).toContainText("11:00 – 13:00");
    expect((await event.boundingBox())!.x).toBeCloseTo(box.x + box.width + 4, -1);

    await event.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const end = await lift(page, event, "end");
    await page.mouse.move(end.grab.x, end.grab.y - 64, { steps: 8 });
    await page.mouse.up();
    await expect(event).toContainText("11:00 – 12:00");

    await event.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect.poll(() => findOverflow(page)).toEqual(FITS);
    await page.keyboard.press("Escape");

    for (const open of ["ControlOrMeta+k", "ControlOrMeta+,"]) {
      await page.keyboard.press(open);
      await expect.poll(() => findOverflow(page)).toEqual(FITS);
      await page.keyboard.press("Escape");
    }
    await page.keyboard.press("ControlOrMeta+2");
    await expect.poll(() => findOverflow(page)).toEqual(FITS);
  });
}

test("a small window at 150% keeps its controls within reach", async ({ page }) => {
  await openScaledWindow(page, {
    events: EVENTS,
    width: 640,
    height: 520,
    preferences: { interfaceScale: 150 },
  });
  await expect.poll(() => width(page)).toBe(427);
  await expect.poll(() => findOverflow(page)).toEqual(FITS);
  await page.keyboard.press("ControlOrMeta+,");
  await expect(page.getByRole("region", { name: "Settings" })).toBeVisible();
  await expect.poll(() => findOverflow(page)).toEqual(FITS);
});

test("the setting previews at once, resets and follows the shortcuts", async ({ page }) => {
  await openScaledWindow(page, { events: EVENTS, preferences: {} });
  await page.keyboard.press("ControlOrMeta+=");
  await page.keyboard.press("ControlOrMeta+=");
  await expect.poll(() => calls(page)).toEqual([100, 110, 120]);
  await page.keyboard.press("ControlOrMeta+-");
  await page.keyboard.press("ControlOrMeta+0");
  await expect.poll(() => calls(page)).toEqual([100, 110, 120, 110, 100]);

  await page.keyboard.press("ControlOrMeta+,");
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  const reset = page.getByRole("button", { name: "Reset interface scale" });
  await expect(reset).toBeDisabled();
  await page.getByRole("combobox", { name: "Interface scale" }).click();
  await page.getByRole("option", { name: "125%" }).click();
  await expect.poll(() => width(page)).toBe(1024);
  await reset.click();
  await expect.poll(() => width(page)).toBe(1280);
  await expect(page.getByRole("combobox", { name: "Interface scale" })).toHaveText("100%");
});

test("a browser keeps its own zoom", async ({ page }) => {
  await openTasks(page);
  await page.evaluate(() => {
    const seen: boolean[] = [];
    Object.assign(window, { seen });
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Meta" && event.key !== "Control") seen.push(event.defaultPrevented);
    });
  });
  for (const key of ["=", "-", "0"]) await page.keyboard.press(`ControlOrMeta+${key}`);
  expect(await page.evaluate(() => (window as unknown as { seen: boolean[] }).seen)).toEqual([
    false,
    false,
    false,
  ]);

  await page.keyboard.press("ControlOrMeta+,");
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Interface scale" })).toBeDisabled();
  await expect(page.locator("#settings-appearance-interface-scale")).toContainText(
    "Use the zoom of your browser instead.",
  );
});
