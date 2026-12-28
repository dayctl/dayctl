import { describe, expect, it, vi } from "vitest";
import type { CommandRegistry } from "../commands/command.types";
import { searchCommands } from "./searchCommands";

import { command, fixture } from "./searchCommands.testSupport";

describe("searchCommands", () => {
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

  it("returns available commands for an empty query", () => {
    const results = searchCommands(fixture(), "");

    expect(results).toHaveLength(8);
    expect(results[0]?.item.id).toBe("event.create");

    expect(results.every(({ score }) => score === 0)).toBe(true);
  });

  it("treats whitespace-only queries as empty", () => {
    expect(searchCommands(fixture(), "   ")).toEqual(searchCommands(fixture(), ""));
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
