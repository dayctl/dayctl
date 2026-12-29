import { expect, it } from "vitest";

import { makeIndex, makeList, makeTask, NOW } from "../tasks.testSupport";
import { describeFoundTask, searchTasks } from "./searchTasks";

const list = makeList("Work");
const title = makeTask({ title: "Invoice", listId: list.id, dueDate: "2027-01-15" });
const notes = makeTask({ title: "Call", notes: "Ask about the invoice" });
const tagged = makeTask({ title: "Pay", tags: ["invoice"] });
const done = makeTask({ title: "Invoice", completedAt: NOW.toISOString() });
const child = makeTask({ title: "Attach receipt", parentId: title.id });
const index = makeIndex({ lists: [list], tasks: [notes, done, tagged, child, title] });
const find = (query: string) => searchTasks(index, query, 10).map(({ task }) => task);

it("searches titles, tags and notes and ranks open titles first", () => {
  const found = find("invoice");

  expect(found[0]).toBe(title);
  expect(new Set(found)).toEqual(new Set([title, done, tagged, notes]));
  expect(find("  ")).toEqual([]);
});

it("describes where a task belongs", () => {
  expect(describeFoundTask(index, title)).toMatch(/^Work · due tomorrow$/i);
  expect(describeFoundTask(index, child)).toBe("Invoice · Work");
  expect(describeFoundTask(index, done)).toBe("Completed");
});
