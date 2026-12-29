// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Calendar } from "../../calendars/calendar.types";
import type { CalendarEvent, RecurringOccurrence } from "../event.types";
import type { EventOverlayState } from "../eventOverlay.types";
import type { UseEventEditorOptions } from "../eventEditor.types";
import { useEventEditor } from "./useEventEditor";

const google: Calendar = {
  id: "google",
  name: "Work",
  color: "#000000",
  source: "google",
  accessLevel: "owner",
  visible: true,
  isDefault: true,
  accountId: "account",
  accountEmail: "person@example.com",
};

const event: CalendarEvent = {
  id: "event",
  calendarId: "google",
  title: "Standup",
  allDay: false,
  startsAt: "2026-12-14T09:00:00.000Z",
  endsAt: "2026-12-14T10:00:00.000Z",
};

const state: EventOverlayState = {
  mode: "edit",
  eventId: "event",
  anchor: { x: 0, y: 0, width: 0, height: 0 } as never,
};

function editor(occurrence?: RecurringOccurrence) {
  const events = [{ ...event, occurrence }];
  const calendars = [google];
  const busyRef = { current: false };
  const onSubmit = vi.fn();
  const onRepeatEvent = vi
    .fn<NonNullable<UseEventEditorOptions["onRepeatEvent"]>>()
    .mockResolvedValue({ seriesId: "event", calendarId: "google" });
  const hook = renderHook(() =>
    useEventEditor({
      state,
      events,
      calendars,
      reminderDefaults: { timed: [10], allDay: [] },
      busyRef,
      onSubmit,
      onRepeatEvent,
      onSaved: vi.fn(),
      onUpdateOccurrence: vi.fn(),
    }),
  );

  return { ...hook, onSubmit, onRepeatEvent };
}

const occurrence: RecurringOccurrence = {
  seriesId: "event",
  originalStart: "20261214T090000",
  revision: "etag",
  modified: false,
};

afterEach(cleanup);

describe("Google events in the editor", () => {
  it("makes an existing event repeat without creating another one", async () => {
    const { result, onSubmit, onRepeatEvent } = editor();

    expect(result.current.repeatAvailable).toBe(true);

    act(() =>
      result.current.updateField("repeat", {
        ...result.current.values!.repeat,
        preset: "daily",
      }),
    );
    await act(async () => {
      await result.current.submit();
    });

    expect(onRepeatEvent).toHaveBeenCalledWith(
      "event",
      expect.objectContaining({
        recurrence: { frequency: "daily", interval: 1, end: { kind: "never" } },
      }),
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("explains a repeat pattern it cannot edit instead of offering controls", () => {
    const { result } = editor(occurrence);

    expect(result.current.repeatAvailable).toBe(false);
    expect(result.current.repeatNote).toMatch("only be changed in Google Calendar");
  });

  it("cannot split a series Google does not have yet", () => {
    const { result } = editor({ ...occurrence, pending: true });

    expect(Object.keys(result.current.unavailableScopes)).toEqual(["following"]);
  });

  it("offers only all events while a change to a synchronized series is queued", () => {
    const { result } = editor({ ...occurrence, pending: true, seriesOnly: true });

    expect(Object.keys(result.current.unavailableScopes)).toEqual(["occurrence", "following"]);
  });
});

describe("where a failed save is reported", () => {
  it.each([
    ["an invalid range beside the dates", "endDate", "2026-12-01", "date"],
    ["a bad repeat interval beside the repeat fields", "repeat", null, "repeat"],
  ] as const)("shows %s", async (_, field, value, expected) => {
    const { result } = editor();

    act(() =>
      result.current.updateField(
        field,
        value ?? { ...result.current.values!.repeat, preset: "custom", interval: "0" },
      ),
    );
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.errorField).toBe(expected);
    expect(result.current.error).not.toBe("");
    expect(result.current.values).not.toBeNull();
  });

  it("reports a refusal from storage once, for the form, and keeps the input", async () => {
    const { result, onSubmit } = editor();
    onSubmit.mockRejectedValue(new Error("Calendar is not writable."));

    act(() => result.current.updateField("title", "Planning"));
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.errorField).toBe("form");
    expect(result.current.error).toBe("Calendar is not writable.");
    expect(result.current.values?.title).toBe("Planning");
  });
});
