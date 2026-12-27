import { describe, expect, it, vi } from "vitest";

import { createRegistryCommandLine } from "../../../app/commands/commandLine/registryCommandLine";
import type { CommandAliases } from "../../../app/commands/commandAliases";
import type { CommandRegistry } from "../../../app/commands/command.types";
import { DEFAULT_PREFERENCES } from "../../../app/preferences/preferences";
import type { Calendar } from "../../calendars/calendar.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { createAccountCommands } from "./calendarAccountCommands";
import { createDateCommand } from "./calendarDateCommand";
import type { DateCommandContext } from "./calendarDateCommand";
import { createEventCommands } from "./calendarEventCommands";
import { createPreferenceCommands } from "./calendarPreferenceCommands";
import { parseNewEvent } from "./newEventArguments";

const calendar = (id: string, name: string, changes: Partial<Calendar> = {}): Calendar => ({
  id,
  name,
  color: "#456789",
  source: "local",
  accessLevel: "owner",
  visible: true,
  isDefault: false,
  accountId: null,
  accountEmail: null,
  ...changes,
});

const calendars = [
  calendar("p", "Personal"),
  calendar("t", "Team calendar", {
    source: "google",
    accountId: "a",
    accountEmail: "a@example.com",
  }),
  calendar("h", "Holidays", { accessLevel: "reader" }),
];
const dates: DateCommandContext = {
  today: new Date(2026, 11, 7),
  selected: new Date(2026, 11, 9),
  format: "DD.MM.YYYY",
  timeFormat: "24h",
  weekStart: 1,
};

function setup(aliases: CommandAliases = {}) {
  const go = vi.fn();
  const create = vi.fn();
  const updateCalendar = vi.fn(() => Promise.resolve(true));
  const updatePreferences = vi.fn();
  const simple = { execute: vi.fn() };
  const registry: CommandRegistry = {
    ...createEventCommands({
      overlay: { state: { mode: "closed" }, create } as unknown as EventOverlayController,
      selectedEvent: null,
      writableCalendarIds: new Set(["p"]),
      selectedDate: new Date(2026, 11, 9),
      minute: 540,
      duration: 45,
      pastedDraft: null,
      busy: false,
      copy: vi.fn(),
      reschedule: {} as Parameters<typeof createEventCommands>[0]["reschedule"],
      focus: {} as Parameters<typeof createEventCommands>[0]["focus"],
      openEventHints: () => false,
      eventHintsEnabled: false,
      calendars,
      dates,
      onReveal: vi.fn(),
    }),
    ...createPreferenceCommands({
      preferences: DEFAULT_PREFERENCES,
      darkMode: true,
      update: updatePreferences,
    }),
    ...createAccountCommands({ calendars, updateCalendar, accounts: null }),
    "calendar.goto": createDateCommand(dates, go),
    "calendar.today": simple,
    "calendar.view": {
      ...simple,
      options: () => ["day", "2", "week", "month"].map((value) => ({ value, label: value })),
    },
    "application.help": simple,
    "help.open": simple,
  };
  const line = createRegistryCommandLine(registry, aliases);
  const run = (input: string) => {
    const result = line.parse(input);

    if (result.ok) registry[result.action.id]?.execute(undefined, result.action.argument);

    return result;
  };
  const names = (input: string) => line.suggest(input).map(({ name }) => name);

  return { line, run, names, go, create, updateCalendar, updatePreferences };
}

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

  it("uses custom names with further arguments", () => {
    const { line } = setup({ v: "view", gm: "goto next monday" });

    expect(line.parse("v week")).toMatchObject({ action: { argument: "week" } });
    expect(line.parse("gm")).toMatchObject({ action: { argument: "2026-12-14" } });
  });
});

describe("suggestions", () => {
  it("completes names, arguments and calendars with spaces", () => {
    const { names } = setup();

    expect(names("we")).toEqual(["week", "weeknumbers"]);
    expect(names(":view w")).toEqual(["view week"]);
    expect(names("calendar hide te")).toEqual(['calendar hide "Team calendar"']);
    expect(names('calendar hide "te')).toEqual(['calendar hide "Team calendar"']);
    expect(names("new Gym @p")).toEqual(["new Gym @Personal"]);
    expect(names("zzz")).toEqual([]);
    expect(names("").length).toBeGreaterThan(20);
  });

  it("says why a command cannot run", () => {
    expect(setup().line.suggest("edit")[0]?.description).toBe("Select an event first.");
  });
});

describe("new events", () => {
  const context = { calendars, duration: 45, today: dates.today };

  it("turns the text into a draft", () => {
    expect(parseNewEvent("19.12 19:00-23:00 Dinner", context)).toMatchObject({
      draft: { title: "Dinner", startTime: "19:00", endTime: "23:00" },
    });
    expect(parseNewEvent("tomorrow 18:00 Gym @Personal", context)).toMatchObject({
      draft: { date: new Date(2026, 11, 8), endTime: "18:45", calendarId: "p", title: "Gym" },
    });
    expect(parseNewEvent("Trip", context)).toMatchObject({
      draft: { allDay: true, title: "Trip" },
    });
  });

  it.each(["March review", "Monday standup", "10/10 dinner", "3 people"])(
    "keeps %j as a title",
    (title) => {
      expect(parseNewEvent(title, context)).toMatchObject({ draft: { title } });
    },
  );

  it.each([
    "31.2 Nope",
    "25:00 Late",
    "19:00-18:00 Backwards",
    "Party @Holidays",
    "Party @Missing",
  ])("rejects %s", (text) => {
    expect(parseNewEvent(text, context).ok).toBe(false);
  });
});
