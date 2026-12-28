import { expect, it } from "vitest";

import type { Calendar } from "./calendar.types";
import { applyPlacement, describePlacement, placeCalendar, stepCalendar } from "./calendarOrder";

const calendar = (id: string, changes: Partial<Calendar> = {}): Calendar => ({
  id,
  name: id,
  color: "#112233",
  source: "local",
  accessLevel: "owner",
  visible: true,
  isDefault: false,
  accountId: null,
  accountEmail: null,
  ...changes,
});
const google = { source: "google", accountId: "one" } as const;
const calendars = [
  calendar("a"),
  calendar("b"),
  calendar("work", google),
  calendar("team", { ...google, groupId: "group" }),
  calendar("c"),
];

it("places a calendar before another one or at the end of its list", () => {
  expect(placeCalendar(calendars, "c", null, "a")?.order).toEqual(["c", "a", "b", "work", "team"]);
  expect(placeCalendar(calendars, "a", null, null)?.order).toEqual(["b", "work", "team", "c", "a"]);
  expect(placeCalendar(calendars, "a", "group", null)).toEqual({
    id: "a",
    groupId: "group",
    order: ["b", "work", "team", "a", "c"],
  });
  expect(placeCalendar(calendars, "a", "empty", null)?.order).toEqual([
    "b",
    "work",
    "team",
    "c",
    "a",
  ]);
  expect(placeCalendar(calendars, "a", null, "b")).toBeNull();
  expect(placeCalendar(calendars, "missing", null, null)).toBeNull();
});

it("steps only among calendars of the same account or group", () => {
  expect(stepCalendar(calendars, "a", -1)).toBeNull();
  expect(stepCalendar(calendars, "c", 1)).toBeNull();
  expect(stepCalendar(calendars, "work", 1)).toBeNull();
  const moved = stepCalendar(calendars, "b", 1)!;
  expect(moved.order).toEqual(["a", "work", "team", "c", "b"]);
  expect(applyPlacement(calendars, moved).map(({ id }) => id)).toEqual(moved.order);
  expect(describePlacement(calendars, moved)).toBe("b moved to position 3 of 3");
  expect(stepCalendar(calendars, "c", -1)?.order).toEqual(["a", "c", "b", "work", "team"]);
});
