import { expect, it, vi } from "vitest";

import type { CalendarEvent } from "../../events/event.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { createEventCommands } from "./calendarEventCommands";

const occurrence: CalendarEvent = {
  id: "series/20261209T090000",
  calendarId: "shared",
  title: "Standup",
  startsAt: "2026-12-09T09:00:00.000Z",
  endsAt: "2026-12-09T09:30:00.000Z",
  occurrence: {
    seriesId: "series",
    originalStart: "20261209T090000",
    revision: "1",
    modified: false,
  },
};

function commands(writable: string[]) {
  return createEventCommands({
    overlay: { state: { mode: "closed" } } as EventOverlayController,
    selectedEvent: occurrence,
    writableCalendarIds: new Set(writable),
    selectedDate: new Date(2026, 11, 9),
    minute: 540,
    duration: 60,
    pastedDraft: null,
    busy: false,
    copy: vi.fn(),
    reschedule: {} as Parameters<typeof createEventCommands>[0]["reschedule"],
    focus: {} as Parameters<typeof createEventCommands>[0]["focus"],
    openEventHints: () => false,
    eventHintsEnabled: false,
    calendars: [],
    dates: { today: new Date(2026, 11, 9), format: "DD.MM.YYYY", timeFormat: "24h" },
    onReveal: vi.fn(),
  });
}

it("lets a writable calendar edit and delete an occurrence but never copy it", () => {
  const registry = commands(["shared"]);

  expect(registry["event.edit"]?.enabled).toBe(true);
  expect(registry["event.delete"]?.enabled).toBe(true);
  expect(registry["event.copy"]?.enabled).toBe(false);
});

it("keeps keyboard edit and delete of an occurrence off in a read-only calendar", () => {
  const registry = commands([]);

  expect(registry["event.edit"]?.enabled).toBe(false);
  expect(registry["event.delete"]?.enabled).toBe(false);
});

it("uses the explicit event anchor for contextual commands", () => {
  const show = vi.fn();
  const confirmDelete = vi.fn();

  const eventAnchor = {
    source: "timeline" as const,
    date: "2026-12-10",
  };

  const registry = createEventCommands({
    overlay: {
      state: { mode: "closed" },
      show,
      confirmDelete,
    } as unknown as EventOverlayController,
    selectedEvent: occurrence,
    eventAnchor,
    writableCalendarIds: new Set(["shared"]),
    selectedDate: new Date(2026, 11, 9),
    minute: 540,
    duration: 60,
    pastedDraft: null,
    busy: false,
    copy: vi.fn(),
    reschedule: {} as Parameters<typeof createEventCommands>[0]["reschedule"],
    focus: {} as Parameters<typeof createEventCommands>[0]["focus"],
    openEventHints: () => false,
    eventHintsEnabled: false,
    calendars: [],
    dates: { today: new Date(2026, 11, 9), format: "DD.MM.YYYY", timeFormat: "24h" },
    onReveal: vi.fn(),
  });

  registry["event.open"]?.execute();
  expect(show).toHaveBeenLastCalledWith(occurrence.id, eventAnchor);

  registry["event.edit"]?.execute();
  expect(show).toHaveBeenLastCalledWith(occurrence.id, eventAnchor, "edit");

  registry["event.delete"]?.execute();
  expect(confirmDelete).toHaveBeenCalledWith(occurrence.id, eventAnchor);
});
