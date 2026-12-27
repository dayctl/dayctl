import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";

const nativeCalls = (page: Page, name: string) =>
  page.evaluate(
    (command) =>
      (window as unknown as { nativeCalls: [string, unknown][] }).nativeCalls
        .filter(([called]) => called === command)
        .map(([, args]) => args),
    name,
  );

test("a new event is saved with its reminders", { tag: "@smoke" }, async ({ page }) => {
  await openOverlapCalendar(page);
  await page.keyboard.press("a");
  const editor = page.getByRole("dialog", { name: "New event" });
  await expect(editor.getByRole("combobox", { name: "Reminder" })).toHaveText("10 minutes before");
  await editor.getByRole("button", { name: "Add reminder" }).click();
  await expect(editor.getByRole("combobox", { name: "Reminder 2" })).toHaveText(
    "30 minutes before",
  );
  await editor.getByLabel("Event title").fill("Planning");
  await editor.getByRole("button", { name: "Create event" }).click();
  await expect(editor).toBeHidden();

  expect(await nativeCalls(page, "create_event")).toEqual([
    expect.objectContaining({ reminders: [10, 30] }),
  ]);
});

test(
  "an alert is snoozed, opened at its event and kept in the history",
  { tag: "@smoke" },
  async ({ page }) => {
    await openOverlapCalendar(page, undefined, {
      reminders: [
        { id: "a", eventId: "partial-a", title: "Design review", start: "2026-01-05T09:00" },
        { id: "b", eventId: "alone", title: "Lunch", start: "2026-01-08T12:00" },
      ],
    });
    const alerts = page.getByRole("region", { name: "Reminders" });
    await expect(alerts.getByRole("alert")).toHaveCount(2);
    await alerts.getByRole("button", { name: "Snooze" }).first().click();
    await expect(alerts.getByRole("alert")).toHaveText(["Lunch"]);

    await alerts.getByRole("button", { name: "Open" }).click();
    await expect(alerts).toBeHidden();
    await expect(
      page.getByRole("dialog", { name: "Event details" }).getByRole("heading", { name: "Lunch" }),
    ).toBeVisible();
    await expect(eventBlock(page, "alone")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Notifications, 1 unread" }).click();
    const history = page.getByRole("dialog", { name: "Notifications" });
    await expect(history.getByText("Lunch")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  },
);

test(
  "the menu bar window lists events, creates one and opens one",
  { tag: "@smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 340, height: 560 });
    await openOverlapCalendar(page, undefined, { path: "/?window=agenda" });
    const agenda = page.getByRole("main", { name: "Upcoming events" });
    await expect(agenda.getByRole("heading", { name: "Up next" })).toBeVisible();
    await expect(agenda.getByRole("button", { name: /Design review.*09:00/ })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    const badge = (await agenda.locator(".agenda__badge").boundingBox())!;
    const date = (await agenda.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(date.x).toBeGreaterThanOrEqual(badge.x + badge.width);
    await expect(agenda.getByText(/^in (1 h|59 min)$/)).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("font-family", /^-apple-system/);

    await agenda.getByRole("button", { name: "More actions" }).click();
    await expect(page.getByRole("menuitem", { name: "Quit dayctl" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem")).toHaveCount(0);
    expect(await nativeCalls(page, "close_agenda")).toHaveLength(0);

    await agenda.getByRole("textbox", { name: "New event" }).fill("today 18:00 Dinner");
    await page.keyboard.press("Enter");
    await agenda.getByRole("button", { name: /Dinner.*18:00/ }).click();
    expect(await nativeCalls(page, "open_calendar_event")).toHaveLength(1);
    expect((await nativeCalls(page, "resize_agenda")).length).toBeGreaterThan(0);

    await page.keyboard.press("Escape");
    expect(await nativeCalls(page, "close_agenda")).toHaveLength(2);
  },
);

test("notification settings ask macOS only on request", async ({ page }) => {
  await openOverlapCalendar(page, undefined, {
    configuration: { general: { advanced_settings: false } },
  });
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Notifications" })).toBeVisible();
  await expect(page.getByText("Snooze for")).toBeHidden();

  await page.getByRole("button", { name: "Send test" }).click();
  await expect(
    page.getByText("macOS has not been asked for permission yet, so the test is an in-app alert"),
  ).toBeVisible();
  await page.getByRole("switch", { name: "Show calendar in the menu bar" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { configurationWrites: object[] }).configurationWrites,
      ),
    )
    .toContainEqual({ path: ["menu_bar", "visible"], value: true });

  expect(await nativeCalls(page, "request_notification_permission")).toEqual([]);
  await page.getByRole("button", { name: "Allow notifications" }).click();
  expect(await nativeCalls(page, "request_notification_permission")).toHaveLength(1);
});

test("commands open the next event and the notification history", async ({ page }) => {
  await openOverlapCalendar(page);
  for (const [command, dialog] of [
    ["upcoming", "Event details"],
    ["notifications", "Notifications"],
  ]) {
    await page.keyboard.press(":");
    await page.getByRole("combobox", { name: /command/i }).fill(command);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: dialog })).toBeHidden();
  }
});
