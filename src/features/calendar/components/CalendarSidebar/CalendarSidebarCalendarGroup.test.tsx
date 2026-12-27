import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Calendar } from "../../../calendars/calendar.types";
import { CalendarSidebarCalendarGroup } from "./CalendarSidebarCalendarGroup";

it("keeps trailing calendar actions in a fixed column for long names across provider groups", () => {
  const calendars: Calendar[] = [
    {
      id: "local",
      name: "A very long personal calendar name",
      color: "#facc15",
      source: "local",
      accessLevel: "owner",
      visible: true,
      isDefault: true,
      accountId: null,
      accountEmail: null,
    },
    {
      id: "google",
      name: "An equally long shared work calendar",
      color: "#3b82f6",
      source: "google",
      accessLevel: "writer",
      visible: true,
      isDefault: false,
      accountId: "account",
      accountEmail: "person@example.com",
    },
  ];
  const { rerender } = render(
    <CalendarSidebarCalendarGroup
      group={{
        id: "local",
        label: "On my Mac",
        provider: "On my Mac",
        account: null,
        source: "local",
        calendars: [calendars[0]],
      }}
      expanded
      onToggle={vi.fn()}
      onToggleCalendar={vi.fn()}
      onEditCalendar={vi.fn()}
      onDeleteCalendar={vi.fn()}
      onSetDefault={vi.fn()}
    />,
  );
  rerender(
    <CalendarSidebarCalendarGroup
      group={{
        id: "google:account",
        label: "person@example.com",
        provider: "Google",
        account: "person@example.com",
        source: "google",
        calendars: [calendars[1]],
      }}
      expanded
      onToggle={vi.fn()}
      onToggleCalendar={vi.fn()}
      onEditCalendar={vi.fn()}
      onDeleteCalendar={vi.fn()}
      onSetDefault={vi.fn()}
    />,
  );
  expect(
    screen.getByRole("button", { name: "An equally long shared work calendar actions" }),
  ).toBeTruthy();
  expect(screen.getByText(calendars[1].name).parentElement?.className).toContain(
    "calendar-sidebar__calendar-row",
  );
  expect(
    screen.getByRole("checkbox", { name: "Show An equally long shared work calendar" }),
  ).toBeTruthy();
});
