import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const PREFERENCES = {
  version: 1,
  appearance: "light",
  startupView: "week",
  lastView: "week",
  firstDayOfWeek: "monday",
  timeFormat: "24h",
  dateFormat: "DD.MM.YYYY",
  eventDuration: 60,
  vimEnabled: false,
  visibleHours: { start: 6, end: 20 },
  automaticPatchUpdates: false,
};

async function prepare(page: Page) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((preferences) => {
    localStorage.setItem("dayctl.preferences.v1", JSON.stringify(preferences));
  }, PREFERENCES);
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function openEditor(page: Page, title: string) {
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Week calendar" })).toBeVisible();
  await page.getByRole("button", { name: "New event" }).first().click();
  await expect(page.getByRole("dialog", { name: "New event" })).toBeVisible();
  await page.getByLabel("Event title").fill(title);
}

async function choose(page: Page, select: string, option: string) {
  await page.getByRole("combobox", { name: select, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

const weekdays = (page: Page, name: string) =>
  page.getByRole("group", { name: "Repeat on" }).getByRole("button", { name });

const repeatChips = (page: Page) =>
  page.locator('[data-pager-current] [data-gesture="event"]:has(svg.lucide-repeat)');

test(
  "creates a custom weekly series with weekday and count termination",
  { tag: "@smoke" },
  async ({ page }) => {
    await prepare(page);
    await openEditor(page, "Standup");

    await choose(page, "Repeat", "Custom");
    await page.getByLabel("Repeat interval").fill("2");
    await weekdays(page, "Friday").click();
    await expect(weekdays(page, "Friday")).toHaveAttribute("aria-pressed", "true");
    await choose(page, "Repeat end", "Ends after occurrences");
    await page.getByLabel("Number of occurrences").fill("3");
    await expect(
      page.getByText("Repeats every 2 weeks on Monday and Friday, 3 times"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Create event" }).click();

    await expect(page.getByRole("dialog", { name: "New event" })).toBeHidden();
    await expect(repeatChips(page)).toHaveCount(2);
  },
);

test("offers every preset and supports monthly and yearly custom patterns", async ({ page }) => {
  await prepare(page);
  await openEditor(page, "Review");
  const repeat = page.getByRole("combobox", { name: "Repeat", exact: true });

  await repeat.click();
  await expect(page.getByRole("option")).toHaveText([
    "Does not repeat",
    "Every day",
    "Every week",
    "Every month",
    "Every year",
    "Custom",
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "New event" })).toBeVisible();

  await choose(page, "Repeat", "Every month");
  await expect(page.getByText("Repeats on day 5 of each month")).toBeVisible();
  await choose(page, "Repeat", "Custom");
  await choose(page, "Repeat frequency", "month");
  await choose(page, "Monthly pattern", "On the first Monday");
  await expect(page.getByText(/Repeats on the first Monday of each month/)).toBeVisible();
  await choose(page, "Repeat frequency", "year");
  await expect(page.getByText("Repeats every year on January 5")).toBeVisible();
});

test("selects a preset with the keyboard and keeps focus in the editor", async ({ page }) => {
  await prepare(page);
  await openEditor(page, "Keyboard");
  const repeat = page.getByRole("combobox", { name: "Repeat", exact: true });

  await repeat.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  await expect(repeat).toContainText("Every day");
  await expect(repeat).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog", { name: "New event" })).toBeVisible();
});

test("rejects invalid recurrence values before saving and keeps the editor", async ({ page }) => {
  await prepare(page);
  await openEditor(page, "Invalid");

  await choose(page, "Repeat", "Custom");
  await page.getByLabel("Repeat interval").fill("0");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a repeat interval from 1 to 999.");

  await page.getByLabel("Repeat interval").fill("1");
  await choose(page, "Repeat end", "Ends after occurrences");
  await page.getByLabel("Number of occurrences").fill("1000");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a number of repeats from 1 to 999.");
  await expect(page.getByLabel("Event title")).toHaveValue("Invalid");
});

test(
  "sends a typed native request, keeps values after a failed save and then succeeds",
  { tag: "@smoke" },
  async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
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
      const requests: unknown[] = [];
      Object.assign(window, { seriesRequests: requests });
      const handlers: Record<string, (args: { request: unknown }) => unknown> = {
        open_repository: () => null,
        list_calendars: () => [calendar],
        list_events: () => [],
        list_event_range: () => ({ items: [], failed: [] }),
        list_accounts: () => [],
        create_event_series: ({ request }) => {
          requests.push(request);
          return requests.length === 1
            ? Promise.reject(Object.assign(new Error("Disk is full."), { code: "INVALID_EVENT" }))
            : { seriesId: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e", calendarId: "local-personal" };
        },
      };
      Object.assign(window, {
        isTauri: true,
        __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
        __TAURI_INTERNALS__: {
          metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
          transformCallback: () => 1,
          unregisterCallback: () => undefined,
          invoke: (command: string, args: { request: unknown }) =>
            command === "plugin:event|listen"
              ? Promise.resolve(1)
              : command in handlers
                ? Promise.resolve(handlers[command](args))
                : Promise.resolve(null),
        },
      });
    });
    await openEditor(page, "Planning");

    await choose(page, "Repeat", "Every week");
    await choose(page, "Repeat end", "Ends on date");
    await page.getByRole("button", { name: "Create event" }).click();

    await expect(page.getByRole("alert")).toHaveText("Disk is full.");
    await expect(page.getByLabel("Event title")).toHaveValue("Planning");
    await expect(page.getByRole("combobox", { name: "Repeat", exact: true })).toContainText(
      "Every week",
    );

    await page.getByRole("button", { name: "Create event" }).click();
    await expect(page.getByRole("dialog", { name: "New event" })).toBeHidden();

    const requests = await page.evaluate(
      () => (window as unknown as { seriesRequests: Record<string, unknown>[] }).seriesRequests,
    );
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({
      calendarId: "local-personal",
      title: "Planning",
      allDay: false,
      recurrence: {
        frequency: "weekly",
        interval: 1,
        weekdays: ["monday"],
        end: { kind: "onDate", date: "2026-02-04" },
      },
    });
    expect(typeof requests[1].timeZone).toBe("string");
  },
);
