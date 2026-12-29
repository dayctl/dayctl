import { expect, it } from "vitest";

import {
  DEFAULT_SIDEBAR_SECTIONS,
  moveItem,
  moveVisibleSection,
  parseSidebarSections,
} from "./sidebarSections";

const ids = (sections: readonly { id: string }[]) => sections.map(({ id }) => id);

it("repairs corrupted or partial section preferences", () => {
  expect(parseSidebarSections("nope")).toEqual(DEFAULT_SIDEBAR_SECTIONS);
  expect(
    parseSidebarSections([{ id: "calendars", visible: false }, { id: "calendars" }, null, {}]),
  ).toEqual([
    { id: "calendars", visible: false },
    { id: "miniCalendar", visible: true },
    { id: "timeline", visible: true },
    { id: "tasks", visible: true },
  ]);
});

it("moves a section and ignores targets outside the list", () => {
  expect(ids(moveItem(DEFAULT_SIDEBAR_SECTIONS, 2, 0))).toEqual([
    "calendars",
    "miniCalendar",
    "timeline",
    "tasks",
  ]);
  expect(moveItem(DEFAULT_SIDEBAR_SECTIONS, 1, 4)).toEqual(DEFAULT_SIDEBAR_SECTIONS);
});

it("moves among visible sections without reordering hidden ones against the others", () => {
  const stored = parseSidebarSections([
    { id: "miniCalendar" },
    { id: "timeline", visible: false },
    { id: "calendars" },
  ]);

  expect(moveVisibleSection(stored, "miniCalendar", 1).map(({ id }) => id)).toEqual([
    "timeline",
    "calendars",
    "miniCalendar",
    "tasks",
  ]);
  expect(moveVisibleSection(stored, "calendars", 0).map(({ id }) => id)).toEqual([
    "calendars",
    "miniCalendar",
    "timeline",
    "tasks",
  ]);
  expect(moveVisibleSection(stored, "calendars", 3)).toEqual(stored);
});
