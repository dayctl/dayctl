import { describe, expect, it, vi } from "vitest";
import { DEFAULT_REPEAT } from "./recurrenceForm";

import type { EventFormValues } from "./eventForm";
import { createEventDraft, draftToForm, moveFormStart } from "./eventForm";
import { formToEvent } from "./eventFormSubmission";

const values: EventFormValues = {
  calendarId: "local-personal",
  title: " Planning ",
  allDay: false,
  date: "2026-12-04",
  startTime: "09:00",
  endDate: "2026-12-04",
  endTime: "10:00",
  location: " Room 2 ",
  description: "Line one\nLine two",
  repeat: DEFAULT_REPEAT,
  reminders: [],
  remindersSynced: false,
};

describe("event form conversion", () => {
  it("defaults to sixty minutes and carries an end across midnight", () => {
    const draft = createEventDraft(new Date(2026, 11, 4), 23 * 60 + 30);

    expect(draft.startTime).toBe("23:30");
    expect(draft.endTime).toBe("00:30");
    expect(draft.endDate.getDate()).toBe(5);
  });

  it("applies the configured default duration without touching explicit end handling", () => {
    const draft = createEventDraft(new Date(2026, 11, 4), 9 * 60, 30);

    expect(draft.startTime).toBe("09:00");
    expect(draft.endTime).toBe("09:30");
    expect(createEventDraft(new Date(2026, 11, 4), 23 * 60, 120).endTime).toBe("01:00");
  });

  it("keeps a requested DST gap time visible for validation instead of normalizing it", () => {
    vi.stubEnv("TZ", "Europe/Prague");

    try {
      const draft = createEventDraft(new Date(2026, 2, 29), 150);
      expect(draft.startTime).toBe("02:30");
      expect(() => formToEvent({ ...draftToForm(draft), title: "Gap event" })).toThrow(
        /does not exist/,
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("creates timed events and supports overnight ranges", () => {
    const event = formToEvent({
      ...values,
      date: "2026-12-04",
      startTime: "23:30",
      endDate: "2026-12-05",
      endTime: "00:30",
    });

    expect(Date.parse(event.endsAt) - Date.parse(event.startsAt)).toBe(60 * 60 * 1000);
    expect(event.title).toBe("Planning");
    expect(event.location).toBe("Room 2");
    expect(event.description).toBe("Line one\nLine two");
    expect(formToEvent({ ...values, calendarId: "work" }).calendarId).toBe("work");
  });

  it("uses date-only inclusive form values and an exclusive stored end date", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");

    try {
      const event = formToEvent({
        ...values,
        allDay: true,
        date: "2026-12-04",
        endDate: "2026-12-06",
      });

      expect(event).toMatchObject({
        allDay: true,
        startsAt: "2026-12-04",
        endsAt: "2026-12-07",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rejects invalid date order and DST gaps", () => {
    expect(() => formToEvent({ ...values, endTime: "08:59" })).toThrow(
      "End time must be after start time.",
    );

    vi.stubEnv("TZ", "Europe/Prague");

    try {
      expect(() =>
        formToEvent({ ...values, date: "2026-03-29", startTime: "02:30", endTime: "03:30" }),
      ).toThrow(/does not exist/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("preserves event duration when changing the start date or time", () => {
    expect(moveFormStart(values, "2026-12-05", "11:30")).toMatchObject({
      date: "2026-12-05",
      startTime: "11:30",
      endDate: "2026-12-05",
      endTime: "12:30",
    });
  });

  it("moves a default end across midnight instead of truncating it", () => {
    expect(moveFormStart(values, "2026-12-04", "23:30")).toMatchObject({
      endDate: "2026-12-05",
      endTime: "00:30",
    });
  });

  it("preserves all-day date span when moving its start date", () => {
    expect(
      moveFormStart(
        { ...values, allDay: true, endDate: "2026-12-06" },
        "2026-12-10",
        values.startTime,
      ),
    ).toMatchObject({ date: "2026-12-10", endDate: "2026-12-12" });
  });

  it("omits cleared optional values", () => {
    const event = formToEvent({ ...values, location: "", description: "" });
    expect(event).not.toHaveProperty("location");
    expect(event).not.toHaveProperty("description");
  });
});
