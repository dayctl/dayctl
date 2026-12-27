import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CommandRegistry } from "../../commands/command.types";
import type { Calendar } from "../../../features/calendars/calendar.types";
import type { CalendarEvent } from "../../../features/events/event.types";
import { useGlobalSearch } from "./useGlobalSearch";

const event: CalendarEvent = {
  id: "event-1",
  calendarId: "calendar-1",
  title: "Project review",
  startsAt: "2027-01-03T10:00:00.000Z",
  endsAt: "2027-01-03T11:00:00.000Z",
};
const calendar: Calendar = {
  id: "calendar-1",
  name: "Work",
  color: "#456789",
  source: "google",
  accessLevel: "reader",
  visible: true,
  isDefault: false,
  accountId: "account-1",
  accountEmail: "me@example.com",
};

interface Props {
  events: readonly CalendarEvent[];
  calendars: readonly Calendar[];
  commands: CommandRegistry;
}

function renderSearch(props: Props, mode: "search" | "palette" = "search") {
  const request = { mode };
  const onRequestChange = vi.fn();
  const onSelectEvent = vi.fn();
  const onExecuteCommand = vi.fn();
  const hook = renderHook(
    (current: Props) =>
      useGlobalSearch({
        request,
        onRequestChange,
        events: current.events,
        calendars: current.calendars,
        commands: current.commands,
        blocked: false,
        formatEventDate: () => "date",
        onSelectEvent,
        onExecuteCommand,
      }),
    { initialProps: props },
  );

  return { ...hook, onRequestChange, onSelectEvent, onExecuteCommand };
}

describe("useGlobalSearch", () => {
  it("revalidates event and calendar availability at selection time", () => {
    const setup = renderSearch({ events: [event], calendars: [calendar], commands: {} });
    act(() => setup.result.current.onQueryChange("project"));
    const oldResult = setup.result.current.results[0];

    setup.rerender({ events: [], calendars: [], commands: {} });
    act(() => {
      setup.result.current.onSelect(oldResult);
    });

    expect(setup.result.current.notice).toBe("This event is no longer available.");
    expect(setup.onSelectEvent).not.toHaveBeenCalled();
    expect(setup.onRequestChange).not.toHaveBeenCalledWith(null);
  });

  it("opens hidden read-only events without changing their calendar state", () => {
    const setup = renderSearch({
      events: [event],
      calendars: [{ ...calendar, visible: false }],
      commands: {},
    });
    act(() => setup.result.current.onQueryChange("project"));
    const result = setup.result.current.results[0];

    act(() => {
      setup.result.current.onSelect(result);
    });

    expect(setup.onSelectEvent).toHaveBeenCalledWith(event);
    expect(setup.onRequestChange).toHaveBeenCalledWith(null);
  });

  it("revalidates command availability before dispatch", () => {
    const enabled = { label: "Settings", execute: vi.fn() };
    const setup = renderSearch(
      {
        events: [],
        calendars: [],
        commands: { "settings.open": enabled },
      },
      "palette",
    );
    const result = setup.result.current.results[0];

    setup.rerender({
      events: [],
      calendars: [],
      commands: { "settings.open": { ...enabled, enabled: false } },
    });
    act(() => {
      setup.result.current.onSelect(result);
    });

    expect(setup.onExecuteCommand).not.toHaveBeenCalled();
  });

  it("asks for a required argument and goes back before it closes", () => {
    const execute = vi.fn();
    const setup = renderSearch(
      {
        events: [],
        calendars: [],
        commands: {
          "calendar.goto": {
            execute,
            options: () => [{ value: "2027-01-04", label: "Next Monday" }],
          },
        },
      },
      "palette",
    );

    act(() => {
      expect(setup.result.current.onSelect(setup.result.current.results[0])).toBe(false);
    });
    expect(setup.result.current.step?.label).toBe("Go to date");
    expect(setup.result.current.results.map(({ title }) => title)).toEqual(["Next Monday"]);

    act(() => setup.result.current.onBack?.());
    expect(setup.result.current.step).toBeNull();

    act(() => {
      setup.result.current.onSelect(setup.result.current.results[0]);
    });
    act(() => {
      setup.result.current.onSelect(setup.result.current.results[0]);
    });
    expect(setup.onExecuteCommand).toHaveBeenCalledWith("calendar.goto", "2027-01-04");
    expect(setup.onRequestChange).toHaveBeenCalledWith(null);
  });

  it("explains why a command is unavailable instead of running it", () => {
    const setup = renderSearch(
      {
        events: [],
        calendars: [],
        commands: {
          "event.delete": {
            execute: vi.fn(),
            enabled: false,
            unavailable: "Select an event first.",
          },
        },
      },
      "palette",
    );

    act(() => setup.result.current.onQueryChange("delete"));
    act(() => {
      setup.result.current.onSelect(setup.result.current.results[0]);
    });

    expect(setup.result.current.notice).toBe("Select an event first.");
    expect(setup.onExecuteCommand).not.toHaveBeenCalled();
  });
});
