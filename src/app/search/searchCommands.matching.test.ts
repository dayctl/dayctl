import { describe, expect, it, vi } from "vitest";
import type { CommandRegistry } from "../commands/command.types";
import { searchCommands } from "./searchCommands";
import { COMMAND_IDS } from "../commands/commandCatalog";
import { command, fixture } from "./searchCommands.testSupport";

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

  it("preserves configured command order for equal scores", () => {
    const results = searchCommands(fixture(), "", 50);

    const registry = fixture();

    expect(results.map(({ item }) => item.id)).toEqual(COMMAND_IDS.filter((id) => id in registry));
  });
});
