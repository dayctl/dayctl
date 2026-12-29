import { describe, expect, it } from "vitest";
import fixtures from "./taskValidation.fixtures.json";
import type { Task } from "../task.types";
import { validateTask, validateTaskBlock, validateTaskList } from "./taskValidation";

describe("task validation shared with the native code", () => {
  it.each(fixtures.tasks)("task $patch", ({ patch, error }) => {
    expect(validateTask({ ...fixtures.task, ...patch } as Task)).toBe(error);
  });

  it.each(fixtures.blocks)("block $patch", ({ patch, error }) => {
    expect(validateTaskBlock({ ...fixtures.block, ...patch })).toBe(error);
  });

  it.each(fixtures.limits)("$count characters of $field", ({ field, count, valid }) => {
    const task = { ...fixtures.task, [field]: "a".repeat(count) };

    expect(validateTask(task as Task) === null).toBe(valid);
  });
});

it("refuses a list name that differs only in case", () => {
  const home = { id: "a", name: "Home", color: "#336699", icon: "list", position: 0 };

  expect(validateTaskList({ ...home, id: "b", name: "home" }, [home])).toMatch(/already exists/);
  expect(validateTaskList(home, [home])).toBeNull();
});
