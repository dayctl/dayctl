import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../../../app/preferences/preferences";
import type { CalendarEvent } from "../../../events/event.types";
import { DEFAULT_SIDEBAR_LAYOUT } from "../../../../app/layouts/sidebarLayout";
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
  calendars: [],
  calendarError: null,
  calendarLoading: false,
  selectedEventId: null,
  sections: DEFAULT_SIDEBAR_LAYOUT.sections,
  collapsedCalendarGroups: [],
  onToggleSection: vi.fn(),
  onToggleCalendarGroup: vi.fn(),
  onSelectDate: vi.fn(),
  onSelectEvent: vi.fn(),
  onToggleCalendar: vi.fn(),
  onUpdateCalendar: vi.fn(),
  onOpenDialog: vi.fn(),
};

it("browses months in the mini calendar without rendering the timeline again", () => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  render(<CalendarSidebar {...props} />, { wrapper: PreferencesProvider });
  const rendered = formatTimelineDay.mock.calls.length;

  expect(rendered).toBeGreaterThan(0);

  fireEvent.click(screen.getByRole("button", { name: "Next month" }));
  fireEvent.click(screen.getByRole("button", { name: "Next month" }));
  fireEvent.click(screen.getByRole("button", { name: "Previous month" }));

  expect(screen.getByText("February 2026")).toBeTruthy();
  expect(props.onSelectDate).not.toHaveBeenCalled();
  expect(formatTimelineDay.mock.calls.length).toBe(rendered);
});
