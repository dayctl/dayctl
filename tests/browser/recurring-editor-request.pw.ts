import { expect, test } from "@playwright/test";

import { prepare, openEditor, choose } from "./recurringEditorFixture";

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
        list_calendar_groups: () => [],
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
