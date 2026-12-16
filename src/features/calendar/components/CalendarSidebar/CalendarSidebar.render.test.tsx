import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { CalendarEvent } from "../../../events/event.types";
import { CalendarSidebar } from "./CalendarSidebar";
import type { CalendarSidebarProps } from "./CalendarSidebar";

const formatTimelineDay = vi.hoisted(() => vi.fn());

vi.mock("../Timeline/timelineFormat", async (importOriginal) => {
  const original = await importOriginal<typeof import("../Timeline/timelineFormat")>();

  return {
    ...original,
    formatTimelineDay: (...args: Parameters<typeof original.formatTimelineDay>) => {
      formatTimelineDay();

      return original.formatTimelineDay(...args);
    },
  };
});

afterEach(() => {
  cleanup();
  formatTimelineDay.mockClear();
});

const events: CalendarEvent[] = [
  {
    id: "one",
    title: "One",
    startsAt: new Date(2026, 0, 6, 9).toISOString(),
    endsAt: new Date(2026, 0, 6, 10).toISOString(),
  },
];

const props: CalendarSidebarProps = {
  selectedDate: new Date(2026, 0, 5),
  events,
  allEvents: events,
  calendars: [],
  calendarError: null,
  calendarLoading: false,
  selectedEventId: null,
  createDisabled: false,
  vimEnabled: false,
  sections: { miniCalendar: true, timeline: true, calendars: true },
  collapsedCalendarGroups: [],
  onToggleSection: vi.fn(),
  onToggleCalendarGroup: vi.fn(),
  onSelectDate: vi.fn(),
  onCreateEvent: vi.fn(),
  onSelectEvent: vi.fn(),
  onToggleCalendar: vi.fn(),
  onCreateCalendar: vi.fn(),
  onUpdateCalendar: vi.fn(),
  onDeleteCalendar: vi.fn(),
};

it("browses months in the mini calendar without rendering the timeline again", () => {
  render(<CalendarSidebar {...props} />);
  const rendered = formatTimelineDay.mock.calls.length;

  expect(rendered).toBeGreaterThan(0);

  fireEvent.click(screen.getByRole("button", { name: "Next month" }));
  fireEvent.click(screen.getByRole("button", { name: "Next month" }));
  fireEvent.click(screen.getByRole("button", { name: "Previous month" }));

  expect(screen.getByText("February 2026")).toBeTruthy();
  expect(props.onSelectDate).not.toHaveBeenCalled();
  expect(formatTimelineDay.mock.calls.length).toBe(rendered);
});
