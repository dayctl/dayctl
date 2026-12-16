import { describe, expect, it } from "vitest";

import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../event.types";
import { localDateTimeToIso } from "./eventDate";
import { copyEvent, pasteEventDraft } from "./eventClipboard";

const timed: CalendarEvent = {
  id: "a",
  title: "Review",
  description: "Notes",
  location: "Room",
  startsAt: localDateTimeToIso("2026-12-08", "10:00"),
  endsAt: localDateTimeToIso("2026-12-08", "11:30"),
};

const allDay: CalendarEvent = {
  id: "b",
  title: "Trip",
  allDay: true,
  startsAt: "2026-12-10",
  endsAt: "2026-12-13",
};

describe("event clipboard", () => {
  it("keeps content and the elapsed duration of a timed event", () => {
    const draft = pasteEventDraft(copyEvent(timed), "2027-01-01", 23 * 60 + 30);

    expect(draft).toMatchObject({
      title: "Review",
      description: "Notes",
      location: "Room",
      startTime: "23:30",
      endTime: "01:00",
    });
    expect(draft && getDateKey(draft.endDate)).toBe("2027-01-02");
  });

  it("keeps the calendar-day span of an all-day event", () => {
    const draft = pasteEventDraft(copyEvent(allDay), "2026-12-30", 0);

    expect(draft?.allDay).toBe(true);
    expect(draft && getDateKey(draft.date)).toBe("2026-12-30");
    expect(draft && getDateKey(draft.endDate)).toBe("2027-01-01");
  });

  it("rejects a start time that does not exist on the target day", () => {
    const gap = new Date(2026, 2, 29, 2, 30).getHours() !== 2;
    const draft = pasteEventDraft(copyEvent(timed), "2026-03-29", 150);

    expect(draft === null).toBe(gap);
  });

  it("carries no identity", () => {
    expect(Object.keys(copyEvent(timed))).not.toContain("id");
  });

  it.each([timed, allDay])("preserves the source calendar when pasting $title", (event) => {
    const source = {
      ...event,
      calendarId: "google-work",
    };

    const clipboard = copyEvent(source);
    const draft = pasteEventDraft(clipboard, "2027-01-01", 540);

    expect(clipboard.calendarId).toBe("google-work");
    expect(draft?.calendarId).toBe("google-work");
  });
});
