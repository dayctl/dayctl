import { expect, it } from "vitest";

import { groupCommands } from "./keymapEdits";

const ids = (...args: Parameters<typeof groupCommands>) =>
  groupCommands(...args).flatMap(([, commands]) => commands);

it.each(["standard", "vim"] as const)("ships %s defaults without conflicts", (profile) => {
  expect(ids(profile, {}, "conflicting")).toEqual([]);
});

it("lists both sides of a conflict and narrows by name or key", () => {
  const keymap = { standard: { "event.create": ["ArrowLeft"] } };

  expect(ids("standard", keymap, "conflicting").sort()).toEqual([
    "calendar.previousDay",
    "event.create",
  ]);
  expect(ids("standard", {}, "all", "previous day")).toEqual(["calendar.previousDay"]);
  expect(ids("standard", {}, "all", "f1")).toEqual(["help.open"]);
});
