import { expect, it } from "vitest";

import type { Calendar } from "./calendar.types";
import { getCalendarLabels, isWritableCalendar } from "./calendarLabels";
import { groupCalendars } from "./groupCalendars";

const calendar = (id: string, name: string, account: string | null, changes = {}): Calendar => ({
  id,
  name,
  color: "#000000",
  source: account ? "google" : "local",
  accessLevel: "owner",
  visible: true,
  isDefault: false,
  accountId: account,
  accountEmail: account,
  ...changes,
});

const calendars = [
  calendar("1", "Work", "z@example.com"),
  calendar("2", "Personal", null),
  calendar("3", "Work", "a@example.com"),
  calendar("4", "Work", "a@example.com"),
  calendar("5", "Holidays", "a@example.com", { accessLevel: "reader" }),
];

it("groups calendars by account and names the provider once", () => {
  expect(
    groupCalendars(calendars).map((group) => [
      group.provider,
      group.account,
      group.calendars.map(({ id }) => id),
    ]),
  ).toEqual([
    ["On my Mac", null, ["2"]],
    ["Google", "a@example.com", ["3", "4", "5"]],
    ["Google", "z@example.com", ["1"]],
  ]);
});

it("disambiguates only repeated names", () => {
  expect(Object.fromEntries(getCalendarLabels(calendars))).toEqual({
    1: "Work (z@example.com)",
    2: "Personal",
    3: "Work (a@example.com)",
    4: "Work (a@example.com) 2",
    5: "Holidays",
  });
});

it("knows which calendars accept events", () => {
  expect(calendars.filter(isWritableCalendar).map(({ id }) => id)).toEqual(["1", "2", "3", "4"]);
});
