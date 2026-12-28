import type { Page } from "@playwright/test";

import type { FixtureBridge } from "./overlapBridge";

export function serveInvitation(page: Page) {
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
