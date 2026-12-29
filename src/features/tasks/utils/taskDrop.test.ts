// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { makeIndex, makeList, makeTask } from "../tasks.testSupport";
import type { TaskActions } from "./taskActions";
import { dropTasksOnView, getTaskDrop } from "./taskDrop";

const list = makeList("Work");
const first = makeTask({ tags: ["home"] });
const second = makeTask();
const listed = makeTask({ listId: list.id });
const child = makeTask({ parentId: first.id });
const index = makeIndex({ lists: [list], tasks: [first, second, listed, child] });
const context = { ids: [first.id], index, parentId: null, sortable: true };

function hover(dataset: DOMStringMap) {
  const element = document.createElement("div");
  Object.assign(element.dataset, dataset);
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 100, 200, 40));
  document.elementFromPoint = () => element;
}

afterEach(() => {
  Reflect.deleteProperty(document, "elementFromPoint");
});

it("places a task beside a task of the same list and level", () => {
  hover({ taskId: second.id });
  expect(getTaskDrop({ x: 0, y: 105 }, context)).toMatchObject({ id: second.id, side: "before" });
  expect(getTaskDrop({ x: 0, y: 135 }, context)).toMatchObject({ id: second.id, side: "after" });
  expect(getTaskDrop({ x: 0, y: 105 }, { ...context, sortable: false })).toBeNull();

  for (const task of [first, listed, child]) {
    hover({ taskId: task.id });
    expect(getTaskDrop({ x: 0, y: 105 }, context)).toBeNull();
  }
});

it("drops on views that change a task and never moves a subtask out", () => {
  hover({ taskView: "today" });
  expect(getTaskDrop({ x: 0, y: 0 }, context)).toMatchObject({ kind: "view", view: "today" });
  expect(getTaskDrop({ x: 0, y: 0 }, { ...context, parentId: first.id })).toBeNull();

  hover({ taskView: "upcoming" });
  expect(getTaskDrop({ x: 0, y: 0 }, context)).toBeNull();
});

it("applies what each view means", () => {
  const actions = {
    moveToList: vi.fn(),
    toggleTag: vi.fn(),
    schedule: vi.fn(),
    someday: vi.fn(),
    complete: vi.fn(),
  };
  const ids = [first.id, second.id];
  const drop = (view: Parameters<typeof dropTasksOnView>[2]) =>
    dropTasksOnView(actions as unknown as TaskActions, ids, view, index);

  drop(`list:${list.id}`);
  expect(actions.moveToList).toHaveBeenCalledWith(ids, list.id);
  drop("tag:home");
  expect(actions.toggleTag).toHaveBeenCalledWith([second.id], "home");
  drop("today");
  expect(actions.schedule).toHaveBeenCalledWith(ids, index.today);
  drop("someday");
  expect(actions.someday).toHaveBeenCalledWith(ids);
  drop("completed");
  expect(actions.complete).toHaveBeenCalledWith(ids);
});
