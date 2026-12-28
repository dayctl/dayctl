import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { Calendar } from "../../../calendars/calendar.types";
import { CalendarSidebarCalendars } from "./CalendarSidebarCalendars";

afterEach(cleanup);

const local: Calendar = {
  id: "local",
  name: "A very long personal calendar name",
  color: "#facc15",
  source: "local",
  accessLevel: "owner",
  visible: true,
  isDefault: true,
  accountId: null,
  accountEmail: null,
};

const google: Calendar = {
  ...local,
  id: "google",
  name: "An equally long shared work calendar",
  source: "google",
  accessLevel: "writer",
  isDefault: false,
  accountId: "account",
  accountEmail: "person@example.com",
};

function setup(calendars: Calendar[]) {
  const onDiscard = vi.fn();

  render(
    <CalendarSidebarCalendars
      calendars={calendars}
      error={null}
      loading={false}
      collapsedGroups={[]}
      onToggleGroup={vi.fn()}
      actions={{
        onToggleCalendar: vi.fn(),
        onEditCalendar: vi.fn(),
        onDeleteCalendar: vi.fn(),
        onSetDefault: vi.fn(),
        onDiscard,
      }}
    />,
  );
  return { onDiscard };
}

function openMenu(name: string) {
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });
}

it("keeps trailing calendar actions in a fixed column for long names across provider groups", () => {
  setup([local, google]);

  for (const { name } of [local, google]) {
    expect(screen.getByRole("button", { name: `${name} actions` })).toBeTruthy();
    expect(screen.getByText(name).parentElement?.className).toContain(
      "calendar-sidebar__calendar-row",
    );
    expect(screen.getByRole("checkbox", { name: `Show ${name}` })).toBeTruthy();
  }
});

it("only offers to remove a calendar that is no longer shared", async () => {
  const { onDiscard } = setup([{ ...google, accessLost: true }]);

  expect(screen.getByRole("img", { name: "No longer shared with you" })).toBeTruthy();
  openMenu(`${google.name} actions`);
  const items = await screen.findAllByRole("menuitem");
  expect(items.map((item) => item.textContent)).toEqual(["Remove calendar…"]);
  fireEvent.click(items[0]);
  expect(onDiscard).toHaveBeenCalled();
});
