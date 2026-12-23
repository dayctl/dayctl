import { webkit } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "../../assets/screenshots");
const port = process.env.PLAYWRIGHT_PORT ?? "1420";
const demoDate = process.env.DAYCTL_DEMO_DATE ?? "2026-02-02";
const baseUrl = `http://127.0.0.1:${port}/?demo=1&demoDate=${demoDate}`;

async function preferences(page, overrides = {}) {
  await page.addInitScript((prefs) => {
    localStorage.setItem(
      "dayctl.preferences.v1",
      JSON.stringify({
        version: 1,
        appearance: "light",
        font: "system",
        animationsEnabled: false,
        startupView: "week",
        lastView: "week",
        firstDayOfWeek: "monday",
        timeFormat: "24h",
        dateFormat: "DD.MM.YYYY",
        eventDuration: 60,
        vimEnabled: true,
        visibleHours: { start: 7, end: 20 },
        automaticPatchUpdates: false,
        ...prefs,
      }),
    );
  }, overrides);
}

async function freshPage(context, overrides = {}) {
  const page = await context.newPage();
  await page.clock.install({ time: new Date(`${demoDate}T09:00:00`) });
  await preferences(page, overrides);
  await page.goto(baseUrl);
  await page.locator('[data-pager-current] [data-gesture="event"]').first().waitFor();
  return page;
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(outDir, name), type: "webp", quality: 92 });
  console.log("captured", name);
}

async function main() {
  await mkdir(outDir, { recursive: true });
  await mkdir(path.join(outDir, "themes"), { recursive: true });

  const browser = await webkit.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  const week = await freshPage(context);
  await shot(week, "week-light.webp");
  await week.close();

  const weekDark = await freshPage(context, { appearance: "dark" });
  await shot(weekDark, "week-dark.webp");
  await weekDark.close();

  const month = await freshPage(context, { startupView: "month", lastView: "month" });
  await shot(month, "month.webp");
  await month.close();

  const day = await freshPage(context, { startupView: "day", lastView: "day" });
  await shot(day, "day.webp");
  await day.close();

  const editor = await freshPage(context);
  await editor.locator('[data-pager-current] [data-gesture="event"]').first().click();
  await editor.getByRole("button", { name: "Edit" }).click();
  await editor.waitForTimeout(200);
  await shot(editor, "event-editor.webp");
  await editor.close();

  const palette = await freshPage(context);
  await palette.keyboard.press("Meta+k");
  await palette.getByRole("dialog", { name: "Command palette" }).waitFor();
  await shot(palette, "command-palette.webp");
  await palette.close();

  const appearance = await freshPage(context);
  await appearance.getByRole("button", { name: "Settings", exact: true }).first().click();
  await appearance.getByRole("button", { name: "Appearance", exact: true }).click();
  await appearance.getByRole("radiogroup", { name: "Theme" }).waitFor();
  await shot(appearance, "appearance.webp");
  await appearance.close();

  const keyboard = await freshPage(context);
  await keyboard.getByRole("button", { name: "Settings", exact: true }).first().click();
  await keyboard
    .getByRole("region", { name: "Settings" })
    .getByRole("button", { name: "Keyboard", exact: true })
    .click();
  await keyboard.waitForTimeout(200);
  await shot(keyboard, "keyboard.webp");
  await keyboard.close();

  const timeline = await freshPage(context);
  const timelineRegion = timeline.getByRole("region", { name: "Timeline" });
  await timelineRegion.hover();
  await timeline.mouse.wheel(0, 240);
  await timeline.waitForTimeout(150);
  await shot(timeline, "timeline.webp");
  await timeline.close();

  const themeSamples = [
    { theme: "dracula", appearance: "dark", file: "themes/dracula.webp" },
    { theme: "nord", appearance: "dark", file: "themes/nord.webp" },
    { theme: "catppuccin", appearance: "light", file: "themes/catppuccin.webp" },
    { theme: "gruvbox", appearance: "light", file: "themes/gruvbox.webp" },
  ];

  for (const sample of themeSamples) {
    const page = await freshPage(context, { theme: sample.theme, appearance: sample.appearance });
    await shot(page, sample.file);
    await page.close();
  }

  await browser.close();
  console.log("done");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
