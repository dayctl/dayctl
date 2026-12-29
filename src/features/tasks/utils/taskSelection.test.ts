import { expect, it } from "vitest";

import {
  EMPTY_TASK_SELECTION,
  getCursor,
  getTargets,
  pickAll,
  placeCursor,
  stepCursor,
  togglePicked,
  toggleVisual,
} from "./taskSelection";

const IDS = ["a", "b", "c", "d"];
const at = (id: string) => placeCursor(IDS, EMPTY_TASK_SELECTION, id);

it("starts on the first row and stays at the same place when a row goes away", () => {
  expect(getCursor(IDS, EMPTY_TASK_SELECTION)).toBe("a");
  expect(getCursor(["a", "c", "d"], at("b"))).toBe("c");
  expect(getCursor(["a", "b", "c"], at("d"))).toBe("c");
  expect(getCursor([], at("d"))).toBeNull();
});

it("moves within the list and drops the selection", () => {
  expect(stepCursor(IDS, at("a"), 2).cursor).toBe("c");
  expect(stepCursor(IDS, at("c"), 9).cursor).toBe("d");
  expect(stepCursor(IDS, at("b"), -9).cursor).toBe("a");
  expect(getTargets(IDS, stepCursor(IDS, pickAll(IDS, at("a")), 1))).toEqual(["b"]);
});

it("extends from the anchor in both directions", () => {
  const down = stepCursor(IDS, at("b"), 2, true);
  expect(getTargets(IDS, down)).toEqual(["b", "c", "d"]);
  expect(getTargets(IDS, stepCursor(IDS, down, -3, true))).toEqual(["a", "b"]);
  expect(getTargets(IDS, stepCursor(IDS, EMPTY_TASK_SELECTION, 1, true))).toEqual(["a", "b"]);
});

it("extends with plain motions in visual mode until it ends", () => {
  const visual = toggleVisual(IDS, at("b"));
  expect(getTargets(IDS, stepCursor(IDS, visual, 1))).toEqual(["b", "c"]);
  expect(getTargets(IDS, toggleVisual(IDS, stepCursor(IDS, visual, 1)))).toEqual(["c"]);
});

it("adds and removes single rows", () => {
  const two = togglePicked(IDS, at("a"), "c");
  expect(getTargets(IDS, two)).toEqual(["a", "c"]);
  expect(getTargets(IDS, togglePicked(IDS, two, "a"))).toEqual(["c"]);
});
