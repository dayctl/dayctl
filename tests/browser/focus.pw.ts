import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const preferences = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    version: 1,
    appearance: "light",
    startupView: "week",
    lastView: "week",
    vimEnabled: false,
    automaticPatchUpdates: false,
    ...extra,
  });

async function open(page: Page, extra: Record<string, unknown> = {}) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((value) => {
    if (!localStorage.getItem("dayctl.preferences.v1")) {
      localStorage.setItem("dayctl.preferences.v1", value);
    }
  }, preferences(extra));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: /Week calendar/ })).toBeVisible();
}

const mod = "ControlOrMeta";

const region = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement
        ?.closest("[data-keyboard-region]")
        ?.getAttribute("data-keyboard-region") ?? "none",
  );

test("F6 cycles regions and remembers the last focus in each", async ({ page }) => {
  await open(page);
  await page.keyboard.press(`${mod}+n`);
  await page.getByLabel("Event title").fill("Focus me");
  await page.keyboard.press(`${mod}+Enter`);
  await expect(page.getByLabel("Event title")).toBeHidden();
  const before = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  expect(await region(page)).toBe("workspace");

  const order: string[] = [];
  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press("F6");
    order.push(await region(page));
  }
  expect(order).toEqual(["sidebar", "toolbar", "workspace"]);
  expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
    before,
  );

  await page.keyboard.press("Shift+F6");
  expect(await region(page)).toBe("toolbar");
});

test(
  "F6 reaches the workspace and draws a focus indicator on it",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page);

    const order: string[] = [];
    for (let step = 0; step < 4; step += 1) {
      await page.keyboard.press("F6");
      order.push(await region(page));
    }
    expect(order).toEqual(["sidebar", "toolbar", "workspace", "sidebar"]);

    await page.keyboard.press("Shift+F6");
    expect(await region(page)).toBe("workspace");
    const outline = await page.evaluate(
      () => getComputedStyle(document.activeElement as Element).outlineStyle,
    );
    expect(outline).toBe("solid");
  },
);

test(
  "focus returns to the workspace after the palette, the editor, a delete and settings",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+n`);
    await page.getByLabel("Event title").fill("Focus me");
    await page.keyboard.press(`${mod}+Enter`);
    await expect(page.getByLabel("Event title")).toBeHidden();

    await page.keyboard.press(`${mod}+n`);
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Event title")).toBeHidden();
    expect(await region(page)).toBe("workspace");

    await page.keyboard.press(`${mod}+f`);
    const hint = page.locator("[data-event-hint]").first();
    await page.keyboard.type((await hint.textContent())?.trim() ?? "");
    await page.keyboard.press("Delete");
    await page.keyboard.press(`${mod}+Enter`);
    await expect(page.getByText("Focus me")).toHaveCount(0);
    expect(await region(page)).toBe("workspace");

    await page.keyboard.press(`${mod}+,`);
    expect(await region(page)).toBe("sidebar");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Settings" })).toBeHidden();
    expect(await region(page)).toBe("workspace");
  },
);

test("the palette, event search and command line each do their own job", async ({ page }) => {
  await open(page, { vimEnabled: true });

  await page.keyboard.press(`${mod}+Shift+F`);
  await expect(page.getByRole("dialog", { name: "Search events" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.keyboard.press(`${mod}+k`);
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.keyboard.press(":");
  const command = page.getByRole("combobox", { name: "Calendar command" });
  await command.fill("new 09:30-10:15 Standup");
  await command.press("Enter");
  await expect(page.getByLabel("Event title")).toHaveValue("Standup");
  await page.keyboard.press(`${mod}+Enter`);

  await expect(page.getByText("Standup").first()).toBeVisible();
});

test("the toolbar keeps the whole date range beside the open Settings panel", async ({ page }) => {
  await open(page);
  const heading = page.getByRole("button", { name: /go to date/ });
  const fits = () =>
    heading.evaluate(
      (element) =>
        element.getBoundingClientRect().width > 100 &&
        [...element.querySelectorAll("*")].every(
          (node) => node.scrollWidth <= node.clientWidth + 1,
        ),
    );

  expect(await fits()).toBe(true);
  await page.keyboard.press(`${mod}+,`);
  await expect(page.getByRole("region", { name: "Settings" })).toBeVisible();
  expect(await fits()).toBe(true);
});
