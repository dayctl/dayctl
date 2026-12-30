import { describe, expect, it } from "vitest";

import { makeBlock, makeIndex, makeTask, TODAY } from "../tasks.testSupport";
import { createTaskIndexReader } from "./taskIndexReader";

describe("task index reader", () => {
  const task = makeTask({ title: "One" });
  const { data } = makeIndex({
    tasks: [task],
    blocks: [makeBlock(task, new Date(2027, 0, 14, 9))],
  });

  it("keeps the grouped blocks when only a task changes", () => {
    const read = createTaskIndexReader();
    const first = read(data, TODAY, "UTC");
    const renamed = { ...data, tasks: new Map([[task.id, { ...task, title: "Two" }]]) };
    const second = read(renamed, TODAY, "UTC");

    expect(second.top[0].title).toBe("Two");
    expect(second.blocks).toBe(first.blocks);
  });

  it("groups the blocks again when they or the time zone change", () => {
    const read = createTaskIndexReader();
    const first = read(data, TODAY, "UTC");
    const moved = read(data, TODAY, "America/Los_Angeles");
    const cleared = read({ ...data, blocks: new Map() }, TODAY, "America/Los_Angeles");

    expect(moved.blocks).not.toBe(first.blocks);
    expect(moved.blocks).toEqual(first.blocks);
    expect(cleared.blocks.size).toBe(0);
  });
});
