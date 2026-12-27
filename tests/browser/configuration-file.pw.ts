import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";

test(
  "the configuration file applies at startup and Settings writes changes back",
  { tag: "@smoke" },
  async ({ page }) => {
    await openOverlapCalendar(page, undefined, {
      configuration: {
        appearance: { mode: "dark", density: "compact" },
        general: { time_format: "sometimes" },
      },
    });
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(html).toHaveAttribute("data-density", "compact");

    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
    const settings = page.getByRole("region", { name: "Settings" });
    await settings.getByRole("button", { name: "Configuration", exact: true }).click();
    await expect(
      settings.getByRole("list", { name: "Settings that need attention" }).getByRole("listitem"),
    ).toHaveCount(1);

    await settings.getByRole("button", { name: "Appearance", exact: true }).click();
    await settings
      .getByRole("group", { name: "Density" })
      .getByRole("button", { name: "Spacious" })
      .click();
    await expect(html).toHaveAttribute("data-density", "spacious");
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { configurationWrites: object[] }).configurationWrites,
        ),
      )
      .toContainEqual({ path: ["appearance", "density"], value: "spacious" });
  },
);
