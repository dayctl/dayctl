import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const SERIES = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";

async function installNativeFixture(page: Page) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((series: string) => {
    const calendar = {
      id: "local-personal",
      name: "Personal",
      color: "#64748b",
      source: "local",
      accessLevel: "owner",
      visible: true,
      isDefault: true,
      accountId: null,
      accountEmail: null,
    };
    const occurrence = (day: string, start: string, end: string) => ({
      event: {
        id: series,
        calendarId: "local-personal",
        title: "Standup",
        startsAt: new Date(`${day}T${start}`).toISOString(),
        endsAt: new Date(`${day}T${end}`).toISOString(),
      },
      occurrence: {
        id: `${series}/${day.replace(/-/g, "")}T090000`,
        seriesId: series,
        originalStart: `${day.replace(/-/g, "")}T090000`,
        revision: "1",
        modified: false,
      },
    });
    const items = [
      occurrence("2026-01-05", "09:00", "10:00"),
      occurrence("2026-01-06", "09:00", "09:10"),
    ];
    const handlers: Record<string, () => unknown> = {
      open_repository: () => null,
      list_calendars: () => [calendar],
      list_calendar_groups: () => [],
      list_events: () => [],
      list_event_range: () => ({ items, failed: [] }),
      list_accounts: () => [],
    };
    Object.assign(window, {
      isTauri: true,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        transformCallback: () => 1,
        unregisterCallback: () => undefined,
        invoke: (command: string) =>
          Promise.resolve(
            command === "plugin:event|listen"
              ? 1
              : command in handlers
                ? handlers[command]()
                : null,
          ),
      },
    });
    localStorage.setItem(
      "dayctl.preferences.v1",
      JSON.stringify({
        version: 1,
        appearance: "light",
        startupView: "week",
        lastView: "week",
        firstDayOfWeek: "monday",
        timeFormat: "24h",
        dateFormat: "DD.MM.YYYY",
        eventDuration: 60,
        vimEnabled: true,
        visibleHours: { start: 6, end: 20 },
        automaticPatchUpdates: false,
      }),
    );
  }, SERIES);
}

const chip = (page: Page, day: string) =>
  page.locator(
    `[data-pager-current] [data-gesture="event"][data-event-id="${SERIES}/${day.replace(/-/g, "")}T090000"]`,
  );

test("shows the repeat icon on a tall time-grid occurrence and hides it when too short for text", async ({
  page,
}) => {
  await installNativeFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Week calendar" })).toBeVisible();

  const tall = chip(page, "2026-01-05");
  await expect(tall).toHaveAttribute("aria-label", /repeats$/);
  await expect(tall.locator("svg.lucide-repeat")).toBeVisible();
  await expect(chip(page, "2026-01-06")).toHaveAttribute("aria-label", /repeats$/);
  await expect(chip(page, "2026-01-06").locator("svg.lucide-repeat")).toBeHidden();
});

test("keeps the accessible repeat label and hides the month icon in a compact layout", async ({
  page,
}) => {
  await installNativeFixture(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.keyboard.press("m");
  await expect(page.getByRole("region", { name: "Month calendar" })).toBeVisible();

  const monthChip = page
    .locator("[data-pager-current] .month-view__event")
    .filter({ hasText: "Standup" })
    .first();
  await expect(monthChip).toBeVisible();
  await expect(monthChip).toHaveAttribute("aria-label", /repeats$/);
  await expect(monthChip.locator("svg.lucide-repeat")).toBeHidden();
});

test("shows the month repeat icon on a desktop layout", async ({ page }) => {
  await installNativeFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.keyboard.press("m");

  const monthChip = page
    .locator("[data-pager-current] .month-view__event")
    .filter({ hasText: "Standup" })
    .first();
  await expect(monthChip.locator("svg.lucide-repeat")).toBeVisible();
});
