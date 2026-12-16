import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import manifest from "../../config/themes.json" with { type: "json" };

const STORAGE_KEY = "yellowey.preferences.v1";

async function seed(page: Page, preferences: Record<string, unknown>) {
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key as string)) {
        localStorage.setItem(key as string, JSON.stringify(value));
      }
    },
    [STORAGE_KEY, { version: 1, ...preferences }],
  );
}

async function openAppearance(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
}

const token = (page: Page, name: string) =>
  page.evaluate(
    (variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(),
    name,
  );

const card = (page: Page, label: string) =>
  page.getByRole("radio", { name: new RegExp(`^${label}`) });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
});

for (const appearance of ["light", "dark"] as const) {
  test(`applies every theme in ${appearance} mode without remounting`, async ({ page }) => {
    await seed(page, { appearance, theme: "tokyo-night" });
    await openAppearance(page);
    await page.evaluate(() => {
      (document.querySelector("#root > *") as HTMLElement & { marker?: boolean }).marker = true;
    });

    for (const theme of manifest.themes) {
      await card(page, theme.label).check({ force: true });

      await expect(page.locator("html")).toHaveAttribute("data-theme-family", theme.id);
      expect(await token(page, "--background")).toBe(theme[appearance].background);
      expect(await token(page, "--accent")).toBe(theme[appearance].accent);
      expect(await token(page, "--event-blue-text")).toBe(theme[appearance]["event-blue-text"]);
      expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toBe(
        appearance,
      );
      expect(
        await page.evaluate(
          () =>
            (JSON.parse(localStorage.getItem("yellowey.preferences.v1")!) as { theme?: string })
              .theme,
        ),
      ).toBe(theme.id);
      await expect(card(page, theme.label)).toBeChecked();
    }

    expect(
      await page.evaluate(
        () => (document.querySelector("#root > *") as HTMLElement & { marker?: boolean }).marker,
      ),
    ).toBe(true);
  });
}

test("previews show their own theme regardless of the active one", async ({ page }) => {
  await seed(page, { appearance: "dark", theme: "yellowey" });
  await openAppearance(page);

  for (const theme of manifest.themes) {
    const preview = page.locator(`[data-theme-family="${theme.id}"][aria-hidden="true"]`);
    await expect(preview).toBeVisible();
    const background = await preview.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    const expected = await page.evaluate((hex) => {
      const probe = document.createElement("span");
      probe.style.color = hex;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, theme.dark.background);

    expect(background).toBe(expected);
  }
});

test("follows system appearance changes without a reload", async ({ page }) => {
  const dracula = manifest.themes.find((theme) => theme.id === "dracula")!;
  await seed(page, { appearance: "system", theme: "dracula" });
  await page.emulateMedia({ colorScheme: "light" });
  await openAppearance(page);
  expect(await token(page, "--background")).toBe(dracula.light.background);

  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => token(page, "--background")).toBe(dracula.dark.background);

  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => token(page, "--background")).toBe(dracula.light.background);

  await page.getByRole("combobox", { name: "Color mode" }).click();
  await page.getByRole("option", { name: "Dark" }).click();
  await expect.poll(() => token(page, "--background")).toBe(dracula.dark.background);
});

test("persists the theme across reloads and ignores invalid stored values", async ({ page }) => {
  await seed(page, { appearance: "light" });
  await openAppearance(page);
  await card(page, "Nord").check({ force: true });
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(card(page, "Nord")).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-theme-family", "nord");

  await page.evaluate((key) => {
    const stored = JSON.parse(localStorage.getItem(key)!) as object;
    localStorage.setItem(key, JSON.stringify({ ...stored, theme: "no-such-theme" }));
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme-family", "yellowey");
  expect(await token(page, "--accent")).toBe(manifest.themes[0].light.accent);
});

test("keeps existing preferences without a theme on the default theme", async ({ page }) => {
  await seed(page, { appearance: "dark", font: "system" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme-family", "yellowey");
  expect(await token(page, "--background")).toBe(manifest.themes[0].dark.background);
});

test("selects themes with the keyboard", async ({ page }) => {
  await seed(page, { appearance: "light" });
  await openAppearance(page);

  await card(page, "Yellowey").focus();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "Dracula")).toBeChecked();
  await expect(card(page, "Dracula")).toBeFocused();
  await expect(page.locator("html")).toHaveAttribute("data-theme-family", "dracula");

  await page.keyboard.press("ArrowDown");
  await expect(card(page, "Catppuccin")).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(card(page, "Dracula")).toBeChecked();
});

test("finds themes from Settings search and focuses the selected card", async ({ page }) => {
  await seed(page, { appearance: "light", theme: "gruvbox" });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();

  await page.getByRole("searchbox", { name: "Search settings" }).fill("alucard");
  await page.getByRole("button", { name: /Theme.*Appearance/ }).click();

  await expect(page.getByRole("heading", { level: 3, name: "Appearance" })).toBeVisible();
  await expect(card(page, "Gruvbox")).toBeFocused();
});

test("keeps reduced motion and focus visible on every theme", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seed(page, { appearance: "dark", theme: "tokyo-night" });
  await openAppearance(page);

  expect(await token(page, "--motion-duration-normal")).toBe("0ms");
  await page.keyboard.press("Tab");
  await card(page, "Yellowey").focus();
  const outline = await page
    .locator("label:has(input:focus-visible)")
    .evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).toBe("solid");
});
