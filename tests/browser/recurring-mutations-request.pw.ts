import { expect, test } from "@playwright/test";

import { PREFERENCES, openOccurrence } from "./recurringMutationsFixture";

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
      list_calendar_groups: () => [],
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
