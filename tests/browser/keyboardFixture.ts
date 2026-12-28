import { expect } from "@playwright/test";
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

export async function openWeek(page: Page, extra: Record<string, unknown> = {}) {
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

export const mod = "ControlOrMeta";
