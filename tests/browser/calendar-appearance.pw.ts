import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { expectReadable } from "./appearanceAudit";
import { openCalendarAccounts } from "./calendarAccountsFixture";
import type { FixtureBridge } from "./overlapBridge";
import { eventBlock } from "./overlapFixture";

function serveInvitation(page: Page) {
  return page.evaluate(() => {
    const { handlers, emit } = (window as unknown as { fixture: FixtureBridge }).fixture;
    const person = (name: string, response: string, me = false) => ({
      name,
      email: `${name.toLowerCase()}@example.com`,
      me,
      response,
      optional: response === "tentative",
    });
    const invitation = {
      organizer: { name: "Ada", email: "ada@example.com", me: false },
      attendees: [
        person("Ada", "accepted"),
        person("Ben", "tentative"),
        person("Cleo", "declined"),
        person("Dana", "needsAction", true),
      ],
      meetingUrl: "https://meet.example.com/plan",
      response: null as string | null,
      stored: null as object | null,
      canRespond: true,
      notificationOptional: true,
      repeats: false,
    };
    const event = {
      id: "review",
      calendarId: "Work",
      title: "Plan review",
      startsAt: new Date("2026-01-06T09:00").toISOString(),
      endsAt: new Date("2026-01-06T10:00").toISOString(),
    };
    Object.assign(handlers, {
      list_events: () => [event],
      list_event_range: () => ({ items: [{ event }], failed: [] }),
      get_invitation: () => invitation,
      respond_to_invitation: ({ response }: { response: string }) =>
        Object.assign(invitation, { response, stored: { response, status: "pending" } }) && {
          ...invitation,
        },
    });
    emit("dayctl://calendar-data-changed");
  });
}

function serveFiles(page: Page) {
  return page.evaluate(() => {
    const { handlers } = (window as unknown as { fixture: FixtureBridge }).fixture;
    const unused = {
      startTime: null,
      end: null,
      endTime: null,
      allDay: null,
      location: null,
      description: null,
      repeats: null,
      timeZone: null,
      uid: null,
    };
    const mapping = { ...unused, title: 0, start: 1, dateOrder: "dayFirst" };
    const event = (title: string, state: string) => ({
      title,
      allDay: true,
      startsAt: "2026-01-08",
      endsAt: "2026-01-09",
      repeats: state === "new",
      state,
    });
    Object.assign(handlers, {
      open_import: () => ({
        token: "one",
        name: "plans.csv",
        table: { headers: ["Title", "Day"], rows: [["Dentist", "08.01.2026"]], mapping },
      }),
      preview_import: () => ({
        newCount: 1,
        existingCount: 1,
        similarCount: 1,
        guestCount: 0,
        skippedCount: 1,
        skipped: [{ label: "Row 4", reason: "The date is missing." }],
        events: [event("Dentist", "new"), event("Gym", "existing"), event("Lunch", "similar")],
        synced: false,
      }),
      confirm_import: () => ({ imported: 1, skipped: 1 }),
      export_calendar: () => ({ file: "Reading.ics", count: 3, skipped: 1, unsent: 0 }),
    });
  });
}

for (const appearance of ["light", "dark"] as const) {
  for (const width of [1280, 400]) {
    test(`setup reads well in a ${appearance} window of ${width}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openCalendarAccounts(page, { appearance });
      await serveFiles(page);
      const dialog = page.getByRole("dialog");
      const add = page.getByRole("button", { name: "Add calendar" });
      const start = async (name: string) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await add.click();
        await page.setViewportSize({ width, height: 800 });
        if (name) await dialog.getByRole("button", { name }).click();
      };
      for (const name of ["", "Google Calendar", "Nextcloud", "Other", "Subscribe", "New local"]) {
        await start(name);
        await expectReadable(dialog);
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
      }
      await start("Import a calendar file");
      await expectReadable(dialog);
      await dialog.getByLabel("Calendar file").setInputFiles({
        name: "plans.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("Title,Day"),
      });
      await expect(dialog.getByRole("list", { name: "Events in this file" })).toBeVisible();
      await expectReadable(dialog);
      await dialog.getByRole("button", { name: /^Import 1 event/ }).click();
      await expect(dialog.getByText("Added 1 event")).toBeVisible();
      await expectReadable(dialog);
    });

    test(`sharing and answers read well in a ${appearance} window of ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openCalendarAccounts(page, { appearance });
      await serveInvitation(page);
      await serveFiles(page);
      await expectReadable(page.getByRole("region", { name: "Calendars" }));
      await page.getByRole("button", { name: "Settings" }).click();
      await page.getByRole("button", { name: "Accounts" }).click();
      await expectReadable(
        page.getByRole("article", { name: "person@google.example Google account" }),
      );
      await page.getByRole("button", { name: "Close settings" }).click();

      await page.getByRole("button", { name: "Work actions" }).click();
      await expectReadable(page.getByRole("menu"));
      await page.getByRole("menuitem", { name: "Share…" }).click();
      await page.setViewportSize({ width, height: 800 });
      const sharing = page.getByRole("dialog", { name: "Share Work" });
      await sharing.getByRole("button", { name: "Select all" }).click();
      await sharing.getByLabel("Email address").fill("new@example.com");
      await expectReadable(sharing);
      await sharing.getByRole("button", { name: "Share 2 calendars" }).click();
      await expect(sharing.getByRole("button", { name: "Try 1 again" })).toBeVisible();
      await expectReadable(sharing);
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1280, height: 800 });

      await page.getByRole("button", { name: "Reading actions" }).click();
      await page.getByRole("menuitem", { name: "Export" }).press("ArrowRight");
      await page.getByRole("menuitem", { name: /ics/i }).press("Enter");
      await expectReadable(page.getByRole("complementary", { name: "Calendar export" }));

      await page.setViewportSize({ width, height: 800 });
      await eventBlock(page, "review").click();
      const details = page.getByRole("dialog", { name: "Event details" });
      await details.getByText("4 guests").click();
      await expectReadable(details);
      await details.getByRole("button", { name: "Accept" }).press("Enter");
      await expect(details.getByText("Your answer is waiting to be sent.")).toBeVisible();
      await expectReadable(details);
    });
  }
}
