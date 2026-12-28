import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { Calendar, UserCalendarGroup } from "../../../calendars/calendar.types";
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

const groups: UserCalendarGroup[] = [
  { id: "work", name: "Work", collapsed: false, visible: true },
  { id: "home", name: "Home", collapsed: false, visible: false },
];

function setup(calendars: Calendar[], userGroups: UserCalendarGroup[] = []) {
  const groupActions = {
    create: vi.fn(),
    update: vi.fn(),
    reorder: vi.fn(),
    remove: vi.fn(),
    assign: vi.fn(),
    place: vi.fn(),
  };
  const onDiscard = vi.fn();

  render(
    <CalendarSidebarCalendars
      calendars={calendars}
      error={null}
      loading={false}
      collapsedGroups={[]}
      onToggleGroup={vi.fn()}
      onRenameGroup={vi.fn()}
      onDeleteGroup={vi.fn()}
      actions={{
        onToggleCalendar: vi.fn(),
        onEditCalendar: vi.fn(),
        onDeleteCalendar: vi.fn(),
        onSetDefault: vi.fn(),
        onDiscard,
        groups: userGroups,
        groupActions,
        onCreateGroup: vi.fn(),
      }}
    />,
  );
  return { groupActions, onDiscard };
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

it("shows grouped calendars from several accounts once and leaves the rest under accounts", () => {
  setup(
    [
      { ...local, groupId: "work" },
      { ...google, groupId: "work" },
      { ...google, id: "other", name: "Other" },
    ],
    groups,
  );

  const work = within(screen.getByRole("group", { name: "Work" }));
  expect(work.getAllByRole("checkbox")).toHaveLength(2);
  expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "On my Mac" })).toBeNull();
  expect(
    within(screen.getByRole("group", { name: "Home" })).getByText(/Drag calendars here/),
  ).toBeTruthy();
});

it("hides a group without touching its calendars and reorders groups from the keyboard", () => {
  const { groupActions } = setup([{ ...local, groupId: "home" }], groups);

  expect(
    screen.getByRole("checkbox", { name: `Show ${local.name}` }).getAttribute("aria-checked"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Show Work" }));
  expect(groupActions.update).toHaveBeenLastCalledWith({ id: "work", visible: false });

  const header = screen.getByRole("button", { name: "Work" });
  fireEvent.keyDown(header, { key: "ArrowUp", altKey: true });
  expect(groupActions.reorder).not.toHaveBeenCalled();
  fireEvent.keyDown(header, { key: "ArrowDown", altKey: true });
  expect(groupActions.reorder).toHaveBeenCalledWith(["home", "work"]);
});

it("moves a calendar to a group from its menu", async () => {
  const { groupActions } = setup([local], groups);

  openMenu(`${local.name} actions`);
  fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Group" }), { key: "ArrowRight" });
  fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Work" }));
  expect(groupActions.assign).toHaveBeenCalledWith("local", "work");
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
