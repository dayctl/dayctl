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

async function createDaily(page: Page, title: string) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((preferences) => {
    localStorage.setItem("dayctl.preferences.v1", JSON.stringify(preferences));
  }, PREFERENCES);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Week calendar" })).toBeVisible();
  await page.getByRole("button", { name: "New event" }).first().click();
  await page.getByLabel("Event title").fill(title);
  await page.getByRole("combobox", { name: "Repeat", exact: true }).click();
  await page.getByRole("option", { name: "Every day", exact: true }).click();
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("dialog", { name: "New event" })).toBeHidden();
}

const chips = (page: Page, title: string) =>
  page.locator('[data-pager-current] [data-gesture="event"]').filter({
    has: page.getByText(title, { exact: true }),
  });

async function openOccurrence(page: Page, title: string, index: number) {
  await chips(page, title).nth(index).click();
  await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
}

test(
  "edits one occurrence, then all events, through the scope selector",
  { tag: "@smoke" },
  async ({ page }) => {
    await createDaily(page, "Standup");
    const total = await chips(page, "Standup").count();
    expect(total).toBeGreaterThan(3);

    await openOccurrence(page, "Standup", 2);
    await page.getByRole("button", { name: /^Edit/ }).click();
    await page.getByLabel("Event title").fill("Planning");
    await page.getByRole("button", { name: "Save changes" }).click();

    const scope = page.getByRole("group", { name: "Apply changes to" });
    await expect(scope.getByRole("radio", { name: "This event" })).toBeChecked();
    await scope.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog", { name: "Edit event" })).toBeHidden();

    await expect(chips(page, "Planning")).toHaveCount(1);
    await expect(chips(page, "Standup")).toHaveCount(total - 1);

    await openOccurrence(page, "Standup", 0);
    await page.getByRole("button", { name: /^Edit/ }).click();
    await page.getByLabel("Event title").fill("Sync");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("radio", { name: "All events" }).check();
    await page
      .getByRole("group", { name: "Apply changes to" })
      .getByRole("button", { name: "Save" })
      .click();

    await expect(chips(page, "Sync")).toHaveCount(total - 1);
    await expect(chips(page, "Planning")).toHaveCount(1);
  },
);

test("keeps the editor values when the scope selector is dismissed with Escape", async ({
  page,
}) => {
  await createDaily(page, "Standup");
  await openOccurrence(page, "Standup", 1);
  await page.getByRole("button", { name: /^Edit/ }).click();
  await page.getByLabel("Event title").fill("Planning");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("group", { name: "Apply changes to" })).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(page.getByRole("group", { name: "Apply changes to" })).toBeHidden();
  await expect(page.getByLabel("Event title")).toHaveValue("Planning");
  await expect(chips(page, "Planning")).toHaveCount(0);
});

test("deletes this and following events and only those", { tag: "@smoke" }, async ({ page }) => {
  await createDaily(page, "Standup");
  const total = await chips(page, "Standup").count();

  await openOccurrence(page, "Standup", 2);
  await page.getByRole("button", { name: /^Delete/ }).click();
  await page.getByRole("radio", { name: "This and following events" }).check();
  await page
    .getByRole("button", { name: /^Delete\s*(⌘|Ctrl)?/ })
    .last()
    .click();

  await expect(page.getByRole("dialog", { name: "Event details" })).toBeHidden();
  await expect(chips(page, "Standup")).toHaveCount(2);
  expect(total).toBeGreaterThan(2);
});

test("cancels one occurrence by keyboard and keeps the others", async ({ page }) => {
  await createDaily(page, "Standup");
  const total = await chips(page, "Standup").count();

  await openOccurrence(page, "Standup", 1);
  await page.getByRole("button", { name: /^Delete/ }).click();
  await expect(page.getByRole("radio", { name: "This event" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radio", { name: "This event" })).toBeHidden();
  await page
    .getByRole("button", { name: /^Delete/ })
    .first()
    .click();
  await page.keyboard.press("Control+Enter");

  await expect(chips(page, "Standup")).toHaveCount(total - 1);
});

test("sends a typed native request with the original position and reports a stale occurrence", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((preferences) => {
    localStorage.setItem("dayctl.preferences.v1", JSON.stringify(preferences));
  }, PREFERENCES);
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
    const series = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
    const requests: unknown[] = [];
    Object.assign(window, { mutationRequests: requests });
    const occurrence = {
      event: {
        id: series,
        calendarId: "local-personal",
        title: "Standup",
        startsAt: new Date(2026, 0, 6, 9).toISOString(),
        endsAt: new Date(2026, 0, 6, 9, 30).toISOString(),
      },
      occurrence: {
        id: `${series}/20260106T090000`,
        seriesId: series,
        originalStart: "20260106T090000",
        revision: "7",
        modified: false,
      },
    };
    const handlers: Record<string, (args: { request: unknown }) => unknown> = {
      open_repository: () => null,
      list_calendars: () => [calendar],
      list_events: () => [],
      list_event_range: () => ({ items: [occurrence], failed: [] }),
      list_accounts: () => [],
      update_recurring_event: ({ request }) => {
        requests.push(request);
        return Promise.reject(
          Object.assign(new Error("This occurrence has changed. Refresh the calendar."), {
            code: "OCCURRENCE_STALE",
          }),
        );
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
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await openOccurrence(page, "Standup", 0);
  await page.getByRole("button", { name: /^Edit/ }).click();
  await page.getByLabel("Event title").fill("Planning");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("radio", { name: "This and following events" }).check();
  await page
    .getByRole("group", { name: "Apply changes to" })
    .getByRole("button", { name: "Save" })
    .click();

  await expect(page.getByRole("alert")).toHaveText(
    "This occurrence has changed. Refresh the calendar.",
  );
  await expect(page.getByLabel("Event title")).toHaveValue("Planning");

  const requests = await page.evaluate(
    () => (window as unknown as { mutationRequests: Record<string, unknown>[] }).mutationRequests,
  );
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    seriesId: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e",
    originalStart: "20260106T090000",
    expectedRevision: "7",
    scope: "following",
    event: { title: "Planning", allDay: false },
  });
});
