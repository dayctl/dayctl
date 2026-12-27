import { describe, expect, it, vi } from "vitest";

import type { Command, CommandRegistry } from "../commands/command.types";

import { searchCommands } from "./searchCommands";
import { COMMAND_IDS } from "../commands/commandCatalog";

function command(label: string, enabled = true): Command {
  return {
    label,
    enabled,
    execute: vi.fn(),
  };
}

function fixture(): CommandRegistry {
  return {
    "event.create": command("Create event"),
    "calendar.today": command("Go to today"),
    "calendar.view.day": command("Day view"),
    "calendar.view.week": command("Week view"),
    "calendar.view.month": command("Month view"),
    "calendar.nextPeriod": command("Next period"),
    "calendar.previousPeriod": command("Previous period"),
    "sidebar.toggle": command("Toggle sidebar"),
    "settings.open": command("Open settings"),
    "help.open": command("Keyboard shortcuts"),
    "updates.check": command("Check for updates"),
  };
}

describe("searchCommands", () => {
  it("searches command labels", () => {
    const results = searchCommands(fixture(), "settings");

    expect(results[0]?.item.id).toBe("settings.open");
  });

  it("searches aliases", () => {
    const results = searchCommands(fixture(), "preferences");

    expect(results[0]?.item.id).toBe("settings.open");
  });

  it("searches calendar commands by their colon command syntax", () => {
    expect(searchCommands(fixture(), ":today")[0]?.item.id).toBe("calendar.today");
  });

  it("supports case-insensitive queries", () => {
    const results = searchCommands(fixture(), "SETTINGS");

    expect(results[0]?.item.id).toBe("settings.open");
  });

  it("supports multiple tokens", () => {
    const results = searchCommands(fixture(), "week view");

    expect(results[0]?.item.id).toBe("calendar.view.week");
  });

  it("matches normalized queries", () => {
    const registry: CommandRegistry = {
      "settings.open": command("Nastavení"),
    };

    const results = searchCommands(registry, "nastaveni");

    expect(results[0]?.item.label).toBe("Nastavení");
  });

  it("requires every query token to match", () => {
    expect(searchCommands(fixture(), "settings holiday")).toEqual([]);
  });

  it("prioritizes command labels over aliases", () => {
    const registry: CommandRegistry = {
      "settings.open": command("Open settings"),
      "help.open": command("Preferences"),
    };

    const results = searchCommands(registry, "preferences");

    expect(results.map(({ item }) => item.id)).toEqual(["help.open", "settings.open"]);
  });

  it("lists unavailable commands last and only while searching", () => {
    const registry: CommandRegistry = {
      "event.edit": {
        ...command("Edit selected event", false),
        unavailable: "Select an event first.",
      },
      "event.undo": command("Undo the last event move"),
    };

    expect(searchCommands(registry, "").map(({ item }) => item.id)).toEqual(["event.undo"]);
    expect(searchCommands(registry, "event").map(({ item }) => item)).toMatchObject([
      { id: "event.undo" },
      { id: "event.edit", disabled: true, detail: "Select an event first." },
    ]);
  });

  it("includes commands with unspecified enabled state", () => {
    const registry: CommandRegistry = {
      "event.create": {
        label: "Create event",
        execute: vi.fn(),
      },
    };

    expect(searchCommands(registry, "create")).toHaveLength(1);
  });

  it("excludes unavailable commands", () => {
    expect(searchCommands({}, "settings")).toEqual([]);
  });

  it("excludes commands that only make sense as keys", () => {
    const registry: CommandRegistry = {
      "calendar.nextSlot": command("Next slot"),
      "event.escape": command("Cancel"),
    };

    expect(searchCommands(registry, "")).toEqual([]);
    expect(searchCommands(registry, "next")).toEqual([]);
  });

  it("lists the options of a command with its keywords and marks the current one", () => {
    const registry: CommandRegistry = {
      "appearance.theme": {
        execute: vi.fn(),
        options: () => [
          { value: "dracula", label: "Dracula", title: "Use Dracula theme" },
          { value: "nord", label: "Nord", title: "Use Nord theme", selected: true },
        ],
      },
    };

    expect(searchCommands(registry, "nord")[0]?.item).toMatchObject({
      id: "appearance.theme",
      argument: "nord",
      selected: true,
    });
    expect(searchCommands(registry, "theme").map(({ item }) => item.label)).toEqual([
      "Change theme",
      "Use Dracula theme",
      "Use Nord theme",
    ]);
  });

  it("finds skipped letters below real matches", () => {
    const registry: CommandRegistry = {
      "sidebar.toggle": command("Toggle sidebar"),
      "view.toggleStatusBar": command("Tsb exact"),
    };

    expect(searchCommands(registry, "tsb").map(({ item }) => item.id)).toEqual([
      "view.toggleStatusBar",
    ]);
    expect(searchCommands(registry, "sdbr").map(({ item }) => item.id)).toEqual(["sidebar.toggle"]);
  });

  it("finds a command by its custom name", () => {
    expect(
      searchCommands(fixture(), "zz", 5, { zz: "sidebar" }).map(({ item }) => item.id),
    ).toEqual(["sidebar.toggle"]);
  });

  it("returns available commands for an empty query", () => {
    const results = searchCommands(fixture(), "");

    expect(results).toHaveLength(8);
    expect(results[0]?.item.id).toBe("event.create");

    expect(results.every(({ score }) => score === 0)).toBe(true);
  });

  it("treats whitespace-only queries as empty", () => {
    expect(searchCommands(fixture(), "   ")).toEqual(searchCommands(fixture(), ""));
  });

  it("preserves configured command order for equal scores", () => {
    const results = searchCommands(fixture(), "", 50);

    const registry = fixture();

    expect(results.map(({ item }) => item.id)).toEqual(COMMAND_IDS.filter((id) => id in registry));
  });

  it("limits the number of results", () => {
    expect(searchCommands(fixture(), "", 3)).toHaveLength(3);
  });

  it.each([0, -1, 0.5, NaN, Infinity])("rejects invalid limit %s", (limit) => {
    expect(searchCommands(fixture(), "", limit)).toEqual([]);
  });

  it("does not execute commands while searching", () => {
    const registry = fixture();

    searchCommands(registry, "");
    searchCommands(registry, "settings");

    for (const entry of Object.values(registry)) {
      expect(entry?.execute).not.toHaveBeenCalled();
    }
  });

  it("returns only serializable command metadata", () => {
    const results = searchCommands(fixture(), "preferences");

    expect(results[0]?.item).toEqual({
      id: "settings.open",
      label: "Open settings",
      group: "Application",
    });
  });

  it("ignores inherited registry entries", () => {
    const registry = Object.create({
      "settings.open": command("Open settings"),
    }) as CommandRegistry;

    expect(searchCommands(registry, "settings")).toEqual([]);
  });

  it("does not mutate the registry", () => {
    const registry = Object.freeze({
      "settings.open": Object.freeze(command("Open settings")),
    });

    expect(searchCommands(registry, "settings")).toHaveLength(1);
  });
});
