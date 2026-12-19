import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CalendarEvent, RecurringOccurrence } from "../../../events/event.types";
import { rescheduleRestrictions } from "../../../events/utils/seriesCapabilities";
import { CalendarRescheduleScope } from "./CalendarRescheduleScope";

afterEach(cleanup);

const occurrence: RecurringOccurrence = {
  seriesId: "series",
  originalStart: "20261214T090000",
  revision: "1",
  modified: false,
};
const before: CalendarEvent = {
  id: "series/20261214T090000",
  title: "Standup",
  startsAt: "2026-12-14T09:00:00.000Z",
  endsAt: "2026-12-14T10:00:00.000Z",
  occurrence,
};
const later = { ...before, startsAt: "2026-12-14T11:00:00.000Z" };
const nextDay = { ...before, startsAt: "2026-12-15T09:00:00.000Z" };
const allDay = { ...before, allDay: true, startsAt: "2026-12-14", endsAt: "2026-12-15" };
const unsent = { ...before, occurrence: { ...occurrence, pending: true } };
const queued = { ...before, occurrence: { ...occurrence, pending: true, seriesOnly: true } };

function offered(from: CalendarEvent, to: CalendarEvent, google = true) {
  render(
    <CalendarRescheduleScope
      eventId="series"
      unavailable={rescheduleRestrictions(from, to, google)}
      onChoose={vi.fn()}
      onCancel={vi.fn()}
    />,
  );

  return ["This event", "This and following events", "All events"].map((name) => {
    const button = screen.queryByRole<HTMLButtonElement>("button", { name });
    return button !== null && !button.disabled;
  });
}

describe("rescheduling a repeating event", () => {
  it.each([
    ["a new time", before, later, true, [true, false, true]],
    ["another day in Google", before, nextDay, true, [true, false, false]],
    ["another day in a local calendar", before, nextDay, false, [true, true, true]],
    ["a switch to all-day in Google", before, allDay, true, [true, false, false]],
    ["a series Google does not have", unsent, later, true, [true, false, true]],
    ["a queued series change", queued, later, true, [false, false, true]],
  ])("offers only what is accepted for %s", (_, from, to, google, expected) => {
    expect(offered(from, to, google)).toEqual(expected);
  });
});

describe("closing the scope popover", () => {
  const view = (open: boolean, event: boolean) => (
    <>
      {event && <button type="button">event</button>}
      <button type="button" data-focus-fallback aria-pressed="true">
        day
      </button>
      {open && (
        <CalendarRescheduleScope
          eventId="series"
          unavailable={{}}
          onChoose={vi.fn()}
          onCancel={vi.fn()}
        />
      )}
    </>
  );

  it.each([
    ["the event it was opened from", true, "event"],
    ["the selected day once that event is gone", false, "day"],
  ])("returns focus to %s", async (_, remains, name) => {
    const { rerender } = render(view(false, true));
    screen.getByRole("button", { name: "event" }).focus();
    rerender(view(true, true));

    rerender(view(false, remains));

    await waitFor(() => expect(document.activeElement?.textContent).toBe(name));
  });
});

describe("choosing a scope by keyboard", () => {
  it("starts on this event, moves with arrows and confirms once", () => {
    const choose = vi.fn();
    render(
      <CalendarRescheduleScope
        eventId="series"
        unavailable={{ following: "Not available" }}
        onChoose={choose}
        onCancel={vi.fn()}
      />,
    );
    const press = (init: KeyboardEventInit) => fireEvent.keyDown(document.activeElement!, init);

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "This event" }));
    press({ key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "All events" }));
    press({ key: "Enter", metaKey: true, repeat: true });
    expect(choose).not.toHaveBeenCalled();
    press({ key: "Enter", metaKey: true });
    expect(choose).toHaveBeenCalledExactlyOnceWith("series");
  });

  it("cancels on Escape", () => {
    const cancel = vi.fn();
    render(
      <CalendarRescheduleScope
        eventId="series"
        unavailable={{}}
        onChoose={vi.fn()}
        onCancel={cancel}
      />,
    );
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(cancel).toHaveBeenCalledOnce();
  });
});
