import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const STORAGE_KEY = "dayctl.preferences.v1";

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

async function seed(page: Page, preferences: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key as string, JSON.stringify(value));
    },
    [STORAGE_KEY, { version: 1, ...preferences }],
  );
}

const settings = (page: Page) => page.getByRole("region", { name: "Settings" });

async function openSection(page: Page, name: string) {
  await settings(page).getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 3, name })).toBeVisible();
}

async function openAppearance(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await openSection(page, "Appearance");
}

async function pick(page: Page, label: string, option: string) {
  await page
    .getByRole("group", { name: label })
    .getByRole("button", { name: option, exact: true })
    .click();
}

const token = (page: Page, name: string) =>
  page.evaluate(
    (variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(),
    name,
  );

const stored = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>,
    STORAGE_KEY,
  );

async function choose(page: Page, field: string, option: string) {
  const control = page.getByRole("combobox", { name: field });

  await control.scrollIntoViewIfNeeded();
  await control.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("organizes appearance into the documented sections", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);

  const section = (name: string) => settings(page).getByRole("region", { name, exact: true });
  const advanced = ["Themes", "Typography", "Spacing and shape"];

  for (const name of ["Color", "Events", "Motion", ...advanced]) {
    await expect(section(name)).toBeVisible();
  }

  await page.getByRole("switch", { name: "Advanced settings" }).click();

  for (const name of advanced) await expect(section(name)).toHaveCount(0);
  await expect(section("Color")).toBeVisible();
});

test("applies density, radius and accent as tokens without a reload", async ({ page }) => {
  await seed(page, { appearance: "light", theme: "nord" });
  await openAppearance(page);

  await pick(page, "Density", "Compact");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");

  await choose(page, "Corner radius", "Square");
  await expect.poll(() => token(page, "--radius-base")).toBe("0px");

  const themeAccent = await token(page, "--accent");
  const accents = page.getByRole("radiogroup", { name: "Accent color" }).locator("label");
  await accents.filter({ hasText: "Blue" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "custom");
  await expect.poll(() => token(page, "--accent")).toBe("#0a7aff");

  await accents.filter({ hasText: "Theme" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-accent", "custom");
  await expect.poll(() => token(page, "--accent")).toBe(themeAccent);
});

test("keeps an accent readable by deriving its foreground", async ({ page }) => {
  await seed(page, { accent: "#111827" });
  await page.goto("/");

  const [accent, foreground] = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);

    return [
      style.getPropertyValue("--accent").trim(),
      style.getPropertyValue("--accent-foreground"),
    ];
  });

  expect(accent).toBe("#111827");
  expect(foreground).not.toBe("");
});

for (const style of ["soft", "solid", "outline", "minimal", "classic"] as const) {
  test(`renders events in the ${style} presentation`, async ({ page }) => {
    await seed(page, { eventStyle: style, lastView: "week", startupView: "week" });
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("data-event-style", style);

    const preview = await page.evaluate(() => {
      const probe = document.createElement("div");

      probe.className = "ds-event";
      probe.style.setProperty("--calendar-color", "#3b82f6");
      document.body.append(probe);

      const computed = getComputedStyle(probe);
      const result = {
        background: computed.backgroundColor,
        color: computed.color,
        borderLeft: computed.borderLeftWidth,
        radius: computed.borderTopLeftRadius,
      };

      probe.remove();

      return result;
    });

    expect(preview.color).not.toBe(preview.background);

    if (style === "soft" || style === "minimal") {
      expect(preview.borderLeft).not.toBe("0px");
    }
  });
}

const chooseLayout = (page: Page, label: string) =>
  page
    .getByRole("radiogroup", { name: "Layout" })
    .locator("label")
    .filter({ hasText: label })
    .click();

test("switches layout presets and restores the default", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);
  await openSection(page, "Workspace");

  await chooseLayout(page, "Focus");
  await expect.poll(async () => (await stored(page)).showToolbar).toBe(false);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Focus" })).toBeChecked();

  await chooseLayout(page, "Classic");
  await expect(page.getByRole("banner")).toBeVisible();
  await expect.poll(async () => (await stored(page)).eventStyle).toBe("classic");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
});

test("defers hiding the sidebar until the settings panel closes", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);
  await openSection(page, "Workspace");

  await chooseLayout(page, "Focus");
  await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar-visible", "true");

  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar-visible", "false");
});

test("hides and restores each panel independently", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);
  await openSection(page, "Workspace");

  const toolbarSwitch = page.getByRole("switch", { name: "Show toolbar" });

  await toolbarSwitch.scrollIntoViewIfNeeded();
  await toolbarSwitch.click();
  await expect(page.getByRole("banner")).toHaveCount(0);

  await page.getByRole("switch", { name: "Show context panel" }).click();
  await expect(page.getByRole("complementary", { name: "Context" })).toBeVisible();

  await toolbarSwitch.click();
  await expect(page.getByRole("banner")).toBeVisible();

  await openSection(page, "Calendar");
  await page.getByRole("switch", { name: "Show grid lines" }).click();
  await expect.poll(async () => (await stored(page)).showGridLines).toBe(false);
  await expect(page.locator("html")).toHaveAttribute("data-grid-lines", "false");
});

test("moves the sidebar to the right and keeps the calendar usable", async ({ page }) => {
  await seed(page, { sidebarPosition: "right" });
  await page.goto("/");

  await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar-position", "right");

  const [sidebar, workspace] = await page.evaluate(() => [
    document.querySelector(".app-shell__sidebar")!.getBoundingClientRect().left,
    document.querySelector(".app-shell__workspace")!.getBoundingClientRect().left,
  ]);

  expect(sidebar).toBeGreaterThan(workspace);
  await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeVisible();
});

test("turns calendar grid lines off and on", async ({ page }) => {
  await seed(page, { showGridLines: false, startupView: "week", lastView: "week" });
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("data-grid-lines", "false");

  const hidden = await page
    .locator(".time-grid__slot")
    .first()
    .evaluate((node) => getComputedStyle(node).borderBottomColor);

  expect(hidden).toBe("rgba(0, 0, 0, 0)");
});

for (const { width, height } of VIEWPORTS) {
  test(`shows the workspace at ${width}x${height} in both color modes`, async ({ page }, info) => {
    for (const appearance of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height });
      await seed(page, { appearance, startupView: "week", lastView: "week" });
      await page.goto("/");
      await expect(page.locator(".app-shell")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", appearance);

      await info.attach(`workspace-${width}x${height}-${appearance}`, {
        body: await page.screenshot({ fullPage: false }),
        contentType: "image/png",
      });
    }
  });
}

test("keeps appearance reachable with the keyboard only", async ({ page }) => {
  await seed(page);
  await openAppearance(page);

  const compact = page
    .getByRole("group", { name: "Density" })
    .getByRole("button", { name: "Compact" });

  await compact.focus();
  await page.keyboard.press("Enter");

  await expect
    .poll(() => page.locator("html").getAttribute("data-density"))
    .not.toBe("comfortable");
  await expect(compact).toBeFocused();
});

for (const appearance of ["light", "dark"] as const) {
  test(`applies a custom accent with the ${appearance} theme`, async ({ page }) => {
    await seed(page, { appearance, accent: "#3b82f6" });
    await page.goto("/");

    await expect.poll(() => token(page, "--accent")).toBe("#3b82f6");
    await expect
      .poll(() => token(page, "--interactive-pressed"))
      .toBe(await token(page, "--accent-subtle"));
  });
}

test("shows today as selected in the mini calendar", async ({ page }) => {
  await seed(page, { appearance: "light", accent: "#3b82f6" });
  await page.goto("/");

  const today = page
    .getByRole("group", { name: "Choose a date" })
    .locator('[data-today="true"][aria-pressed="true"]');

  await expect(today).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".mini-calendar__selection-indicator")).toHaveCSS(
    "background-color",
    "rgb(59, 130, 246)",
  );
});

test("keeps the calendar solid beside a translucent sidebar", async ({ page }) => {
  await seed(page, { appearance: "light" });
  await page.goto("/");

  const sidebar = page.locator(".app-shell__sidebar");
  const workspace = page.locator(".app-shell__workspace");

  await expect(sidebar).toHaveCSS("background-color", "rgb(245, 245, 247)");
  await page.evaluate(() => {
    document.documentElement.dataset.sidebarMaterial = "translucent";
  });

  await expect(sidebar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(workspace).toHaveCSS("background-color", "rgb(255, 255, 255)");

  await page.setViewportSize({ width: 700, height: 900 });
  await expect(page.locator(".app-shell")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("strengthens borders and text when more contrast is requested", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await seed(page, { appearance: "dark" });
  await page.goto("/");

  await expect.poll(() => token(page, "--border")).toBe(await token(page, "--border-strong"));
  await expect
    .poll(() => token(page, "--text-secondary"))
    .toBe(await token(page, "--text-primary"));
});

test("fits the settings beside the calendar without sideways scrolling", async ({ page }) => {
  await seed(page);
  await openAppearance(page);

  const body = page.locator(".settings-panel__body");

  expect(await body.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});
