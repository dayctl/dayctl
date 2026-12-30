import { describe, expect, it } from "vitest";

import { buildBindings, findConflicts, formatSequence, getSequences, parseKeymap } from "./keymap";
import { yieldsToUser } from "./keymap";
import { isValidSequence } from "./keymapSequences";
import { getBindingToken } from "./keymapSequences";

const key = (init: Partial<KeyboardEvent>) =>
  ({
    key: "",
    code: "",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    keyCode: 0,
    ...init,
  }) as KeyboardEvent;

describe("getBindingToken", () => {
  it("maps the primary modifier per platform", () => {
    expect(getBindingToken(key({ key: "k", metaKey: true }), true)).toBe("Mod+k");
    expect(getBindingToken(key({ key: "k", ctrlKey: true }), false)).toBe("Mod+k");
    expect(getBindingToken(key({ key: "k", ctrlKey: true }), true)).toBe("Ctrl+k");
  });

  it("follows the logical key on ASCII layouts and falls back to the physical key otherwise", () => {
    expect(getBindingToken(key({ key: "k", code: "KeyV", metaKey: true }), true)).toBe("Mod+k");
    expect(getBindingToken(key({ key: "к", code: "KeyK", metaKey: true }), true)).toBe("Mod+k");
    expect(getBindingToken(key({ key: "˚", code: "KeyK", altKey: true }), true)).toBe("Alt+k");
    expect(getBindingToken(key({ key: "Dead" }))).toBeNull();
    expect(getBindingToken(key({ key: "F6", shiftKey: true }))).toBe("Shift+F6");
  });

  it("keeps shift only for named keys and chords", () => {
    expect(getBindingToken(key({ key: "G", shiftKey: true }))).toBe("G");
    expect(getBindingToken(key({ key: "Tab", shiftKey: true }))).toBe("Shift+Tab");
    expect(getBindingToken(key({ key: "T", metaKey: true, shiftKey: true }), true)).toBe(
      "Mod+Shift+t",
    );
  });

  it("uses the physical key under Alt and ignores modifiers, IME and unknown keys", () => {
    expect(
      getBindingToken(key({ key: "¡", code: "Digit1", altKey: true, metaKey: true }), true),
    ).toBe("Mod+Alt+1");
    expect(getBindingToken(key({ key: "Shift", shiftKey: true }))).toBeNull();
    expect(getBindingToken(key({ key: "a", isComposing: true }))).toBeNull();
    expect(getBindingToken(key({ key: "Process", keyCode: 229 }))).toBeNull();
    expect(getBindingToken(key({ key: " " }))).toBe("Space");
  });
});

describe("task shortcuts", () => {
  it("may repeat calendar keys but not application or shared ones", () => {
    expect(findConflicts("vim", {}, "tasks.next", "h")).toEqual(["tasks.collapse"]);
    expect(findConflicts("vim", {}, "calendar.nextDay", "j")).toEqual(["calendar.nextSlot"]);
    expect(findConflicts("vim", {}, "task.move", "b")).toEqual(["sidebar.toggle"]);
    for (const profile of ["vim", "standard"] as const) {
      for (const { command, keys } of buildBindings(profile, {})) {
        if (!yieldsToUser(command)) continue;
        expect(findConflicts(profile, {}, command, keys.join(" ")), command).toEqual([]);
      }
    }
  });

  it("yield to shortcuts chosen before tasks existed", () => {
    const vim = { "sidebar.toggle": ["s"], "calendar.today": ["x"], "event.edit": ["Mod+2"] };

    expect(getSequences("vim", { vim }, "task.schedule")).toEqual([]);
    expect(getSequences("vim", { vim }, "task.delete")).toEqual(["x"]);
    expect(getSequences("vim", { vim }, "tasks.open")).toEqual([]);
    expect(
      getSequences("vim", { vim: { ...vim, "task.schedule": ["w"] } }, "task.schedule"),
    ).toEqual(["w"]);
  });
});

describe("interface scale shortcuts", () => {
  const press = (init: Partial<KeyboardEvent>) =>
    getBindingToken(key({ metaKey: true, ...init }), true);

  it("are pressed the same way on keyboards with and without a plain plus key", () => {
    const increase = getSequences("vim", {}, "scale.increase");

    expect(increase.every((sequence) => isValidSequence(sequence, "standard"))).toBe(true);
    expect(increase).toContain(press({ key: "=", code: "Equal" }));
    expect(increase).toContain(press({ key: "+", code: "Equal", shiftKey: true }));
    expect(increase).toContain(press({ key: "=", code: "Equal", shiftKey: true }));
    expect(increase).toContain(press({ key: "+", code: "Digit1" }));
    expect(getSequences("vim", {}, "scale.reset")).toContain(press({ key: "é", code: "Digit0" }));
  });

  it("yield to a shortcut the user already gave to another command", () => {
    const standard = { "calendar.today": ["Mod+0"] };

    expect(getSequences("standard", { standard }, "scale.reset")).toEqual([]);
    expect(getSequences("standard", { standard }, "scale.decrease")).toEqual(["Mod+-"]);
  });
});

describe("isValidSequence", () => {
  it("accepts Vim sequences only in the Vim profile", () => {
    expect(isValidSequence("g g", "vim")).toBe(true);
    expect(isValidSequence("g g", "standard")).toBe(false);
    expect(isValidSequence("Mod+Shift+t", "standard")).toBe(true);
    expect(isValidSequence("Shift+Mod+t", "standard")).toBe(false);
    expect(isValidSequence("Mod+", "standard")).toBe(false);
    expect(isValidSequence("Nope", "vim")).toBe(false);
  });
});

describe("parseKeymap", () => {
  it("drops unknown commands, malformed shapes and invalid sequences", () => {
    expect(
      parseKeymap({
        vim: { "event.create": ["n", "bad key", 3], "gone.command": ["x"], "event.edit": "e" },
        standard: { "event.delete": [] },
        extra: {},
      }),
    ).toEqual({ vim: { "event.create": ["n"] }, standard: { "event.delete": [] } });
    expect(parseKeymap(null)).toEqual({});
    expect(parseKeymap([])).toEqual({});
  });
});

describe("effective bindings", () => {
  it("falls back to defaults and lets an empty override disable a command", () => {
    expect(getSequences("vim", {}, "event.create")).toEqual(["a"]);
    expect(getSequences("vim", { vim: { "event.create": [] } }, "event.create")).toEqual([]);
    expect(
      buildBindings("vim", { vim: { "event.create": [] } }).some(
        (b) => b.command === "event.create",
      ),
    ).toBe(false);
  });

  it("keeps profiles separate", () => {
    const overrides = { vim: { "event.create": ["n"] } };

    expect(getSequences("standard", overrides, "event.create")).toEqual(["Mod+n"]);
    expect(buildBindings("standard", overrides).every((b) => b.modes.join() === "normal")).toBe(
      true,
    );
  });
});

describe("findConflicts", () => {
  it("detects exact duplicates and sequence prefixes", () => {
    expect(findConflicts("vim", {}, "event.create", "x")).toContain("event.delete");
    expect(findConflicts("vim", {}, "event.create", "g")).toContain("calendar.startOfMonth");
    expect(findConflicts("vim", {}, "event.create", "g g x")).toContain("calendar.startOfMonth");
    expect(findConflicts("vim", {}, "event.create", "q")).toEqual([]);
  });

  it("ignores the command itself and honours overrides", () => {
    expect(findConflicts("vim", {}, "event.create", "a")).not.toContain("event.create");
    expect(
      findConflicts("standard", { standard: { "event.delete": [] } }, "event.create", "Delete"),
    ).toEqual([]);
  });
});

it("formats sequences per platform", () => {
  expect(formatSequence("Mod+Shift+ArrowLeft", true)).toBe("⌘ ⇧ ←");
  expect(formatSequence("Mod+k", false)).toBe("Ctrl+K");
  expect(formatSequence("g g", false)).toBe("g g");
});

it("lets a user's binding keep a key that a newer default would take", () => {
  const overrides = { standard: { "event.create": ["Mod+k"] } };

  expect(getSequences("standard", overrides, "palette.open")).toEqual([]);
  expect(getSequences("standard", {}, "palette.open")).toEqual(["Mod+k"]);
});
