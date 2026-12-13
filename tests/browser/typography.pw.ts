import { expect, test } from "@playwright/test";

import manifest from "../../config/fonts.json" with { type: "json" };

for (const font of manifest.fonts) {
  test(`renders the interface with ${font.label}`, async ({ page }) => {
    const requested: string[] = [];
    page.on("request", (request) => requested.push(request.url()));
    await page.addInitScript(
      (id) =>
        localStorage.setItem("yellowey.preferences.v1", JSON.stringify({ version: 1, font: id })),
      font.id,
    );
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-font", font.id);
    await page.keyboard.press(":");
    const command = page.getByLabel("Calendar command");
    await expect(command).toBeVisible();

    const family = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((node) => getComputedStyle(node).fontFamily);
    const expected = font.family ?? "-apple-system";

    expect(await family("body")).toContain(expected);
    expect(await family("button")).toContain(expected);
    expect(await command.evaluate((node) => getComputedStyle(node).fontFamily)).toContain(
      font.fallback === "mono" ? expected : "ui-monospace",
    );

    if (font.family) {
      const loaded = await page.evaluate(async (name) => {
        const faces = await document.fonts.load(`600 14px "${name}"`, "Příliš žluťoučký");
        return faces.map((face) => face.status);
      }, font.family);

      expect(loaded).toEqual(["loaded", "loaded"]);
    }

    const files = requested.filter((url) => url.includes(".woff2"));
    expect(files.every((url) => url.includes(`/${font.id}-latin`))).toBe(true);
    expect(requested.every((url) => new URL(url).origin === new URL(page.url()).origin)).toBe(true);
  });
}
