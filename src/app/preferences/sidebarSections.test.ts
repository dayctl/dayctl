import { expect, it } from "vitest";

import {
  DEFAULT_SIDEBAR_SECTIONS,
  moveSidebarSection,
  moveVisibleSidebarSection,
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
  ]);
});

it("moves a section and ignores targets outside the list", () => {
  expect(ids(moveSidebarSection(DEFAULT_SIDEBAR_SECTIONS, "calendars", 0))).toEqual([
    "calendars",
    "miniCalendar",
    "timeline",
  ]);
  expect(moveSidebarSection(DEFAULT_SIDEBAR_SECTIONS, "timeline", 3)).toEqual(
    DEFAULT_SIDEBAR_SECTIONS,
  );
});

it("moves among visible sections without reordering hidden ones against the others", () => {
  const stored = parseSidebarSections([
    { id: "miniCalendar" },
    { id: "timeline", visible: false },
    { id: "calendars" },
  ]);

  expect(moveVisibleSidebarSection(stored, "miniCalendar", 1).map(({ id }) => id)).toEqual([
    "timeline",
    "calendars",
    "miniCalendar",
  ]);
  expect(moveVisibleSidebarSection(stored, "calendars", 0).map(({ id }) => id)).toEqual([
    "calendars",
    "miniCalendar",
    "timeline",
  ]);
  expect(moveVisibleSidebarSection(stored, "calendars", 2)).toEqual(stored);
});
