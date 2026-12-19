import { expect, it } from "vitest";

import type { Calendar } from "./calendar.types";
import { canRenameCalendar } from "./calendarRename";

const base: Calendar = {
  id: "calendar",
  name: "Calendar",
  color: "#64748b",
  source: "google",
  accessLevel: "reader",
  visible: true,
  isDefault: false,
  accountId: "account",
  accountEmail: "person@example.com",
};

it("renames local calendars, personal names and writable shared names only", () => {
  expect(canRenameCalendar({ ...base, source: "local", accessLevel: "owner" })).toBe(true);
  expect(canRenameCalendar({ ...base, renameScope: "personal" })).toBe(true);
  expect(canRenameCalendar({ ...base, renameScope: "shared", accessLevel: "writer" })).toBe(true);
  expect(canRenameCalendar({ ...base, renameScope: "shared" })).toBe(false);
  expect(canRenameCalendar(base)).toBe(false);
});
