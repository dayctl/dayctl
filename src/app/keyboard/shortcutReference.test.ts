// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { getStatusBarHints } from "./shortcutReference";
import { getShortcutGroups } from "./shortcutGroups";
import { getEventEditorShortcutGroups } from "./shortcutReferenceGroups";
import { EVENT_EDITOR_BINDINGS } from "../../features/events/keyboard/eventEditorBindings";
import { EVENT_EDITOR_EX_COMMANDS } from "../../features/events/keyboard/eventEditorCommandLine";
import { KEY_BINDINGS, getBindingLabel } from "./keybindings";
import { APPLICATION_SHORTCUTS, formatApplicationShortcut } from "./applicationShortcuts";
import { COMMAND_LINE_ENTRIES } from "../commands/commandLine/registryCommandLine";

describe("contextual status bar hints", () => {
  it("preserves calendar shortcuts by default", () => {
    expect(getStatusBarHints("normal")).toEqual([
      { keys: "h j k l", description: "Move" },
      { keys: "a", description: "New" },
      { keys: "f", description: "Find event" },
      { keys: ":", description: "Command" },
      { keys: "?", description: "Help" },
    ]);
  });

  it("shows editor navigation in normal mode", () => {
    const hints = getStatusBarHints("normal", "eventEditor", true);

    expect(hints).toContainEqual({
      keys: "i",
      description: "Edit",
    });

    expect(hints).toContainEqual({
      keys: "a",
      description: "Append",
    });

    expect(hints).toContainEqual({
      keys: ":",
      description: "Command",
    });

    expect(hints).toContainEqual({
      keys: "ga",
      description: "All day",
    });

    expect(hints).not.toContainEqual({
      keys: "a",
      description: "New",
    });
  });

  it("shows insert mode shortcuts", () => {
    expect(getStatusBarHints("insert", "eventEditor", true)).toEqual([
      { keys: "Esc", description: "Normal" },
      { keys: "Tab", description: "Next field" },
      { keys: "⌘ ↵", description: "Save" },
    ]);
  });

  it.each(["normal", "insert"] as const)("shows the non-Apple save shortcut in %s mode", (mode) => {
    expect(getStatusBarHints(mode, "eventEditor", false)).toContainEqual({
      keys: "Ctrl+Enter",
      description: "Save",
    });
  });

  it.each(["visual", "visualLine", "command"] as const)(
    "does not show unrelated editor hints in %s mode",
    (mode) => {
      expect(getStatusBarHints(mode, "eventEditor")).toEqual([]);
    },
  );

  it("preserves calendar visual mode hints", () => {
    expect(getStatusBarHints("visual", "calendar")).toContainEqual({
      keys: "h j k l",
      description: "Extend",
    });
  });
});

describe("shortcut reference groups", () => {
  it("includes application, calendar, editor and command line contexts", () => {
    const contexts = new Set(getShortcutGroups().map(({ context }) => context));

    expect(contexts).toEqual(new Set(["application", "calendar", "eventEditor", "commandLine"]));
  });

  it("includes every registered calendar and application shortcut", () => {
    const groups = getShortcutGroups(KEY_BINDINGS, true);

    for (const binding of KEY_BINDINGS) {
      expect(
        groups.find(({ context, name }) => context === "calendar" && name === binding.group)?.rows,
      ).toContainEqual({
        keys: binding.keys[0] === "Escape" ? "Esc" : getBindingLabel(binding),
        description: binding.description,
        modes: binding.modes,
        command: binding.command,
      });
    }

    const applicationRows = groups.find(({ context }) => context === "application")?.rows;
    for (const shortcut of APPLICATION_SHORTCUTS) {
      expect(applicationRows).toContainEqual({
        keys: formatApplicationShortcut(shortcut, true),
        description: shortcut.description,
        modes: ["normal", "visual", "visualLine"],
      });
    }
  });

  it("includes calendar commands and shared command line interactions", () => {
    const groups = getShortcutGroups();
    const calendarCommands = groups.find(({ name }) => name === "Calendar commands")?.rows;
    const interactions = groups.find(({ name }) => name === "Command line interactions")?.rows;

    for (const entry of COMMAND_LINE_ENTRIES) {
      expect(calendarCommands).toContainEqual({
        keys: `:${entry.usage}`,
        description: entry.description,
        modes: ["command"],
      });
    }

    expect(interactions?.map(({ keys }) => keys)).toEqual(["Enter", "↑ ↓", "Tab", "Esc"]);
  });

  it("does not repeat a shortcut row in the same context and mode", () => {
    const rows = getShortcutGroups().flatMap((group) =>
      group.rows.map(
        (row) => `${group.context}:${row.keys}:${row.modes.join(",")}:${row.description}`,
      ),
    );

    expect(new Set(rows).size).toBe(rows.length);
  });

  it("includes every registered editor binding", () => {
    const rows = getEventEditorShortcutGroups().flatMap(({ rows }) => rows);

    for (const binding of EVENT_EDITOR_BINDINGS) {
      expect(rows).toContainEqual({
        keys: binding.keys.join(""),
        description: binding.description,
        modes: binding.modes,
        command: binding.command,
      });
    }
  });

  it("includes every editor command", () => {
    const rows = getEventEditorShortcutGroups().flatMap(({ rows }) => rows);

    for (const definition of EVENT_EDITOR_EX_COMMANDS) {
      expect(rows).toContainEqual({
        keys: `:${definition.command}`,
        description: definition.description,
        modes: ["command"],
      });
    }
  });

  it.each([
    [true, "⌘ ↵"],
    [false, "Ctrl+Enter"],
  ] as const)("formats the save shortcut for platform %s", (apple, keys) => {
    const rows = getEventEditorShortcutGroups(apple).flatMap(({ rows }) => rows);

    expect(rows).toContainEqual({
      keys,
      description: "Save and close event",
      modes: ["normal", "insert"],
    });
  });

  it("does not include empty groups", () => {
    expect(getShortcutGroups().every(({ rows }) => rows.length > 0)).toBe(true);
  });
});
