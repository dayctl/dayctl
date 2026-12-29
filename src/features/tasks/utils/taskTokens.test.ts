import { expect, it } from "vitest";

import type { Task, TaskList } from "../task.types";
import { createTaskIndex } from "./taskIndex";
import { getActiveToken, getTokenDraft, getTokenSuggestions, readTokens } from "./taskTokens";

const list = { id: "l1", name: "Side projects", position: 0 } as TaskList;
const tagged = { id: "t1", parentId: null, tags: ["Focus"], completedAt: null } as unknown as Task;
const index = createTaskIndex(
  {
    tasks: new Map([["t1", { ...tagged, position: 0, dueDate: null, scheduledDate: null }]]),
    lists: new Map([["l1", list]]),
    blocks: new Map(),
  },
  "2026-01-05",
);
const dates = (query: string) =>
  query === "tomorrow" ? [{ value: "2026-01-06", label: "Tomorrow", input: "tomorrow" }] : [];
const read = (text: string) => readTokens(text, index, dates);

it("reads a list with spaces, existing and new tags, a priority and a date", () => {
  const { text, tokens } = read("Review release @side projects #focus #review !high ^tomorrow");

  expect(text).toBe("Review release");
  expect(getTokenDraft(tokens)).toEqual({
    listId: "l1",
    tags: ["Focus", "review"],
    priority: 3,
    scheduledDate: "2026-01-06",
    someday: false,
  });
});

it("keeps ordinary titles literal", () => {
  for (const title of [
    "Mail nora@example.com",
    "Learn C# basics",
    "Fix issue #123",
    "Ship it! now",
    "Meet @nobody",
    "Raise ^ 2",
    "Order !important parts",
  ]) {
    expect(read(title)).toEqual({ text: title, tokens: [] });
  }
});

it("replaces a repeated priority and ignores a repeated tag", () => {
  expect(getTokenDraft(read("Call #focus #FOCUS !low !high").tokens)).toEqual({
    tags: ["Focus"],
    priority: 3,
  });
});

it("suggests while typing and offers a new tag last", () => {
  expect(getActiveToken("Call @si")).toEqual({ kind: "list", query: "si", start: 5 });
  expect(getActiveToken("Call # ")).toBeNull();
  expect(
    getTokenSuggestions({ kind: "tag", query: "foc" }, index, dates).map(({ value }) => value),
  ).toEqual(["Focus", "foc"]);
});
