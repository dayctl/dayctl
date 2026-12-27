import { describe, expect, it } from "vitest";

import { createEventDraft, draftToForm } from "./eventForm";
import { getReminderChange, toggleAllDay } from "./eventReminders";

const defaults = { timed: [10], allDay: [-540] };
const values = {
  ...draftToForm(createEventDraft(new Date(2026, 11, 7))),
  title: "Planning",
  reminders: [10],
};

describe("all-day toggle", () => {
  it("switches a new event between the defaults until its reminders are changed", () => {
    const allDay = toggleAllDay(values, defaults);

    expect(allDay).toMatchObject({ allDay: true, reminders: [-540] });
    expect(toggleAllDay(allDay, defaults).reminders).toEqual([10]);
    expect(toggleAllDay({ ...values, reminders: [5] }, defaults).reminders).toEqual([5]);
  });

  it("leaves the reminders of an existing event alone", () => {
    expect(toggleAllDay(values, null).reminders).toEqual([10]);
  });
});

describe("saved reminder change", () => {
  it("always sends the reminders of a new event", () => {
    expect(getReminderChange({ ...values, reminders: [60, 10, 60] }, null)).toEqual({
      minutes: [10, 60],
    });
  });

  it("sends nothing while the reminders stay the same", () => {
    expect(getReminderChange({ ...values, title: "Other" }, values)).toBeUndefined();
    expect(getReminderChange({ ...values, reminders: [10, 10] }, values)).toBeUndefined();
  });

  it("tells a change of the reminders alone from a change of the event", () => {
    const reminders: number[] = [];

    expect(getReminderChange({ ...values, reminders }, values)).toEqual({
      minutes: [],
      remindersOnly: true,
    });
    expect(getReminderChange({ ...values, reminders, title: "Other" }, values)).toEqual({
      minutes: [],
      remindersOnly: false,
    });
  });
});
