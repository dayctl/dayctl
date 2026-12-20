import { describe, expect, it, vi } from "vitest";

import type { CommandRegistry } from "../commands/command.types";
import type { Calendar } from "../../features/calendars/calendar.types";
import type { CalendarEvent } from "../../features/events/event.types";
import { buildSearchResults } from "./searchResultAdapters";

const event: CalendarEvent = {
  id: "event-1",
  calendarId: "work",
  title: "Project review",
  startsAt: "2027-01-03T10:00:00.000Z",
  endsAt: "2027-01-03T11:00:00.000Z",
};

function calendar(id: string, overrides: Partial<Calendar> = {}): Calendar {
  return {
    id,
    name: "Work",
    color: "#456789",
    source: "google",
    accessLevel: "writer",
    visible: true,
    isDefault: false,
    accountId: "account-1",
    accountEmail: "me@example.com",
    ...overrides,
  };
}

function results(events: readonly CalendarEvent[], calendars: readonly Calendar[]) {
  const commands: CommandRegistry = {
    "settings.open": { label: "Settings", execute: vi.fn() },
  };

  return buildSearchResults({
    events,
    calendars,
    commands,
    query: "project",
    mode: "search",
    formatEventDate: () => "03.01.2027, 10:00–11:00",
  });
}

describe("buildSearchResults", () => {
  it("keeps events out of the palette and lists recent commands first", () => {
    const commands: CommandRegistry = {
      "event.create": { label: "New event", execute: vi.fn() },
      "settings.open": { label: "Settings", execute: vi.fn() },
    };

    const found = buildSearchResults({
      events: [event],
      calendars: [calendar("work")],
      commands,
      query: "",
      mode: "palette",
      recent: ["settings.open"],
      formatEventDate: () => "",
    });

    expect(found.map((result) => [result.kind === "command" && result.group, result.id])).toEqual([
      ["Recent", "settings.open"],
      ["Events", "event.create"],
    ]);
  });

  it("lists each pending occurrence separately and says it is not synchronized", () => {
    const occurrences = ["20270103T100000", "20270110T100000"].map((originalStart) => ({
      ...event,
      id: `event-1/${originalStart}`,
      syncState: "pending" as const,
    }));

    const found = results(occurrences, [calendar("work")]);

    expect(found.map((result) => result.id)).toEqual(occurrences.map(({ id }) => id));
    expect(found[0]).toHaveProperty("subtitle", expect.stringContaining("Waiting to sync"));
  });

  it("includes hidden and read-only event calendars with presentation metadata", () => {
    const [result] = results(
      [event],
      [calendar("work", { visible: false, accessLevel: "reader" })],
    );

    expect(result).toMatchObject({
      kind: "event",
      title: "Project review",
      color: "#456789",
      subtitle: "03.01.2027, 10:00–11:00 · Work · Hidden calendar",
    });
  });

  it("excludes events with removed calendars and free/busy-only access", () => {
    expect(results([event], [])).toEqual([]);
    expect(results([event], [calendar("work", { accessLevel: "freeBusyReader" })])).toEqual([]);
  });

  it("uses account identity only to disambiguate duplicate calendar names", () => {
    const [result] = results(
      [event],
      [calendar("work"), calendar("other", { accountEmail: "other@example.com" })],
    );

    expect(result.kind).toBe("event");
    if (result.kind === "event") {
      expect(result.subtitle).toContain("me@example.com");
    }
  });

  it("does not mutate the source collections", () => {
    const events = Object.freeze([Object.freeze(event)]);
    const calendars = Object.freeze([Object.freeze(calendar("work"))]);

    expect(results(events, calendars)).toHaveLength(1);
    expect(events[0]).toBe(event);
    expect(calendars[0]?.id).toBe("work");
  });
});
