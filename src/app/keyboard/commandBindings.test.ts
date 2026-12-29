// @vitest-environment jsdom
import { expect, it } from "vitest";

import { getBindingToken } from "./keymapSequences";
import { normalizeSequence, resolveCommandKeyboard } from "./commandBindings";

const resolve = (keybindings: Record<string, string>, vimEnabled = false, keymap = {}) =>
  resolveCommandKeyboard({
    commandAliases: { gm: "goto next monday" },
    keybindings,
    keymap,
    vimEnabled,
  });

it.each([
  ["cmd+shift+t", "Mod+Shift+t"],
  ["shift+option+Command+F5", "Mod+Alt+Shift+F5"],
  ["ctrl+esc", "Ctrl+Escape"],
  ["shift+a", "A"],
  ["g  x", "g x"],
])("reads %s as %s", (text, sequence) => {
  expect(normalizeSequence(text, true)).toBe(sequence);
});

it.each([
  ["ctrl+alt+j", { ctrlKey: true, altKey: true }],
  ["meta+j", { metaKey: true }],
])("matches the keys pressed for %s on every platform", (text, modifiers) => {
  const event = new KeyboardEvent("keydown", { key: "j", code: "KeyJ", ...modifiers });

  for (const apple of [true, false]) {
    expect(normalizeSequence(text, apple)).toBe(getBindingToken(event, apple));
  }
});

it("binds commands, arguments and aliases", () => {
  const { bindings, bindingIssues } = resolve({
    "cmd+shift+t": "gm",
    "cmd+shift+s": "sync",
  });

  expect(bindingIssues).toEqual([]);
  expect(bindings).toMatchObject([
    { keys: ["Mod+Shift+t"], command: "calendar.goto", argument: "next monday" },
    { keys: ["Mod+Shift+s"], command: "sync.run", argument: "" },
  ]);
});

it.each([
  ["cmd+n", "already used by"],
  ["cmd+k", "already used by"],
  ["cmd+q", "reserved"],
  ["g x", "Vim"],
  ["cmd+nonsense", "not a valid"],
])("refuses %s", (key, message) => {
  const { bindings, bindingIssues } = resolve({ [key]: "today" });

  expect(bindings).toEqual([]);
  expect(bindingIssues[0]?.message).toContain(message);
});

it("accepts a shortcut that a task command also uses", () => {
  expect(resolve({ s: "sync", x: "today" }, true).bindingIssues.map(({ key }) => key)).toEqual([
    "x",
  ]);
  expect(resolve({ "cmd+2": "sync" }).bindingIssues).toEqual([]);
});

it("refuses unknown commands, needless arguments and repeated shortcuts", () => {
  const { bindings, bindingIssues } = resolve({
    "alt+1": "shell rm",
    "alt+2": "today now",
    "alt+3": "today",
    "option+3": "sync",
  });

  expect(bindings).toHaveLength(1);
  expect(bindingIssues.map(({ key }) => key)).toEqual(["alt+1", "alt+2", "option+3"]);
});

it("lets a shortcut chosen in Settings win", () => {
  const keymap = { standard: { "event.create": ["Mod+Shift+t"] } };

  expect(resolve({ "cmd+shift+t": "today" }, false, keymap).bindings).toEqual([]);
  expect(resolve({ "cmd+n": "today" }, false, keymap).bindings).toHaveLength(1);
});

it("accepts sequences with Vim but not a prefix of an existing one", () => {
  expect(resolve({ "g x": "today" }, true).bindings).toHaveLength(1);
  expect(resolve({ g: "today" }, true).bindings).toEqual([]);
});
