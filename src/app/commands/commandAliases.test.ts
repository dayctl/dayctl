import { describe, expect, it } from "vitest";

import { checkAliases, locateCommand } from "./commandAliases";
import {
  COMMAND_IDS,
  COMMAND_LINE_NAMES,
  COMMAND_SHORTHANDS,
  getCommandDefinition,
} from "./commandCatalog";

describe("catalog", () => {
  it("gives every command line name to one command", () => {
    const names = COMMAND_IDS.flatMap((id) => getCommandDefinition(id).names ?? []);

    expect(new Set(names).size).toBe(names.length);
    expect(COMMAND_LINE_NAMES.size).toBe(names.length);
    expect(new Set(COMMAND_IDS).size).toBe(COMMAND_IDS.length);
  });

  it("has a unique label for each command in the palette", () => {
    const labels = COMMAND_IDS.map((id) => getCommandDefinition(id).label);

    expect(new Set(labels).size).toBe(labels.length);
  });

  it("only shortens commands that exist", () => {
    for (const [name, target] of COMMAND_SHORTHANDS) {
      expect(COMMAND_LINE_NAMES.has(name)).toBe(false);
      expect(locateCommand(target).ok).toBe(true);
    }
  });
});

describe("aliases", () => {
  it("prefers the longest name and keeps quoted words together", () => {
    expect(locateCommand("sync status")).toMatchObject({ command: { id: "sync.status" } });
    expect(locateCommand("sync me@example.com")).toMatchObject({
      command: { id: "sync.run", argument: "me@example.com" },
    });
    expect(locateCommand('calendar show "My  team"')).toMatchObject({
      command: { id: "calendars.show", argument: "My  team" },
    });
  });

  it("follows chains and stops at loops", () => {
    const aliases = { a: "b", b: "view week", x: "y", y: "x" };

    expect(locateCommand("a", aliases)).toMatchObject({ command: { argument: "week" } });
    expect(locateCommand("x", aliases)).toEqual({
      ok: false,
      message: "The alias x refers to itself.",
    });
  });

  it("allows repeating a built-in name but not replacing one", () => {
    const { valid, issues } = checkAliases({
      W: "view week",
      focus: "layout focus",
      today: "sync",
      week: "view month",
      "two words": "today",
      nothing: "unknown",
      constructor: "today",
    });

    expect(valid).toEqual({ w: "view week", focus: "layout focus", constructor: "today" });
    expect(issues.map(({ key }) => key)).toEqual(["today", "week", "two words", "nothing"]);
  });

  it("keeps an alias that has the first word of a newer command", () => {
    const { valid, issues } = checkAliases({ task: "task new", list: "calendar list" });

    expect(issues).toEqual([]);
    expect(locateCommand("task Buy milk", valid)).toMatchObject({
      command: { id: "task.create", argument: "Buy milk" },
    });
    expect(locateCommand("list", valid)).toMatchObject({ command: { id: "calendars.list" } });
  });

  it("tries the commands of the open workspace first", () => {
    expect(locateCommand("delete", {}, "task")).toMatchObject({ command: { id: "task.delete" } });
    expect(locateCommand("delete")).toMatchObject({ command: { id: "event.delete" } });
    expect(locateCommand("goto friday", {}, "task")).toMatchObject({
      command: { id: "calendar.goto", argument: "friday" },
    });
    expect(locateCommand("due", { due: "sync" }, "task")).toMatchObject({
      command: { id: "sync.run" },
    });
  });
});
