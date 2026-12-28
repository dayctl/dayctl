import { describe, expect, it } from "vitest";

import { setup } from "./calendarCommandLine.testSupport";

describe("parsing", () => {
  it.each([
    ["today", "calendar.today", undefined],
    [":week", "calendar.view", "week"],
    ["  Month ", "calendar.view", "month"],
    ["view 2", "calendar.view", "2"],
    ["new", "event.create", undefined],
    ["statusbar show", "view.toggleStatusBar", "show"],
    ["focus", "appearance.layout", "focus"],
    ["theme tokyo night", "appearance.theme", "tokyo-night"],
    ["accent #AABBCC", "appearance.accent", "#aabbcc"],
    ['calendar hide "Team calendar"', "calendars.hide", "t"],
    ["calendar hide team", "calendars.hide", "t"],
  ])("runs %s", (input, id, argument) => {
    const { line } = setup();
    const result = line.parse(input);

    expect(result).toMatchObject({ ok: true, action: { id, argument } });
  });

  it.each([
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
    "theme nothing",
    'calendar show "Personal',
    "calendar default Holidays",
    "goto",
    "goto 2027-02-29",
    "goto someday",
    "edit",
    "delete",
  ])("rejects %j", (input) => {
    expect(setup().line.parse(input).ok).toBe(false);
  });

  it("previews and opens the resolved date", () => {
    const { line, run, go } = setup();

    expect(line.describe?.("goto next friday")).toContain("11");
    run("goto tomorrow 14:30");
    expect(go).toHaveBeenCalledWith({ date: new Date(2026, 11, 8), minute: 870 });
  });

  it("changes the theme of the mode on screen", () => {
    const { run, updatePreferences } = setup();

    run("theme dracula");
    expect(updatePreferences).toHaveBeenLastCalledWith({ darkTheme: "dracula" });
    run("theme light");
    expect(updatePreferences).toHaveBeenLastCalledWith({ appearance: "light" });
  });

  it("changes calendars by their stable ID", () => {
    const { run, updateCalendar } = setup();

    run("calendar show Personal");
    expect(updateCalendar).not.toHaveBeenCalled();
    run('calendar toggle "Team calendar"');
    expect(updateCalendar).toHaveBeenLastCalledWith({ id: "t", visible: false });
    run("calendar default team");
    expect(updateCalendar).toHaveBeenLastCalledWith({ id: "t", isDefault: true });
  });

  it("adds, imports, exports and groups calendars", () => {
    const { run, groupActions, setup: calendarSetup } = setup();

    run("calendar add");
    expect(calendarSetup.open).toHaveBeenLastCalledWith();
    run("import");
    expect(calendarSetup.open).toHaveBeenLastCalledWith({ id: "import" });
    run("export personal");
    expect(calendarSetup.exportCalendar).toHaveBeenCalledWith("p", "ics");
    run("group new Side projects");
    expect(groupActions.create).toHaveBeenCalledWith("Side projects");
    run("group toggle work");
    expect(groupActions.update).toHaveBeenCalledWith({ id: "g", visible: false });
  });

  it("uses custom names with further arguments", () => {
    const { line } = setup({ v: "view", gm: "goto next monday" });

    expect(line.parse("v week")).toMatchObject({ action: { argument: "week" } });
    expect(line.parse("gm")).toMatchObject({ action: { argument: "2026-12-14" } });
  });
});
