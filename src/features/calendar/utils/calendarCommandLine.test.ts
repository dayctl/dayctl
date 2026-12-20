import { describe, expect, it } from "vitest";

import { getDateKey } from "../../../shared/calendarDate";
import type { Calendar } from "../../calendars/calendar.types";
import { parseCommandLine, suggestCommands } from "./calendarCommandLine";

const id = (input: string) => {
  const result = parseCommandLine(input);

  return result.ok && result.action.type === "command" ? result.action.id : result;
};

describe("parseCommandLine", () => {
  it("maps the supported commands", () => {
    expect(id("today")).toBe("calendar.today");
    expect(id(":week")).toBe("calendar.view.week");
    expect(id("  Month ")).toBe("calendar.view.month");
    expect(id("day")).toBe("calendar.view.day");
    expect(id("new")).toBe("event.create");
    expect(id("sidebar")).toBe("sidebar.toggle");
    expect(id("help")).toBe("help.open");
    expect(id("view 4")).toBe("calendar.view.4days");
  });

  it("validates goto dates", () => {
    const ok = parseCommandLine("goto 2028-02-29");

    expect(ok.ok && ok.action.type === "goto" && getDateKey(ok.action.date)).toBe("2028-02-29");
    expect(parseCommandLine("goto 2027-02-29").ok).toBe(false);
    expect(parseCommandLine("goto").ok).toBe(false);
    expect(parseCommandLine("goto tomorrow").ok).toBe(false);
  });

  it("rejects bad views, arguments and unknown input", () => {
    for (const input of [
      "view 7",
      "view",
      "view 2 3",
      "today now",
      "rm -rf",
      "constructor",
      "toString",
      "__proto__",
      "",
      "   ",
    ]) {
      expect(parseCommandLine(input).ok, input).toBe(false);
    }
  });
});

describe("suggestCommands", () => {
  it("filters by prefix of the command name", () => {
    expect(suggestCommands("w").map((entry) => entry.name)).toEqual(["week"]);
    expect(suggestCommands("goto 2026").map((entry) => entry.name)).toEqual(["goto"]);
    expect(suggestCommands("").length).toBeGreaterThan(5);
    expect(suggestCommands("zzz")).toEqual([]);
  });
});

const calendar = (id: string, name: string, accessLevel = "owner") =>
  ({ id, name, accessLevel }) as Calendar;
const context = {
  calendars: [calendar("p", "Personal"), calendar("h", "Holidays", "reader")],
  duration: 45,
  today: new Date(2026, 11, 7),
};

it("turns :new arguments into a draft for the editor", () => {
  expect(parseCommandLine(":new 19.12 19:00-23:00 Dinner", context)).toMatchObject({
    action: { type: "create", draft: { title: "Dinner", startTime: "19:00", endTime: "23:00" } },
  });
  expect(parseCommandLine(":new tomorrow 18:00 Gym @Personal", context)).toMatchObject({
    action: {
      draft: { date: new Date(2026, 11, 8), endTime: "18:45", calendarId: "p", title: "Gym" },
    },
  });
  expect(parseCommandLine(":new Trip", context)).toMatchObject({
    action: { draft: { allDay: true, title: "Trip" } },
  });
});

it.each([
  ":new 31.2 Nope",
  ":new 25:00 Late",
  ":new 19:00-18:00 Backwards",
  ":new Party @Holidays",
  ":new Party @Missing",
  ":theme nothing",
])("rejects %s", (line) => {
  expect(parseCommandLine(line, context).ok).toBe(false);
});

it("completes arguments", () => {
  expect(suggestCommands(":view w", context).map(({ name }) => name)).toEqual(["view week"]);
  expect(suggestCommands(":new Gym @p", context).map(({ name }) => name)).toEqual([
    "new Gym @Personal",
  ]);
});
