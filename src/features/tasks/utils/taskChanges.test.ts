import { expect, it } from "vitest";
import { applyTaskChange, diffTaskData } from "../store/taskData";
import { makeBlock, makeIndex, makeList, makeTask, NOW } from "../tasks.testSupport";
import {
  completeTasks,
  createTask,
  duplicateTasks,
  editTasks,
  reopenTasks,
  setSomeday,
} from "./taskChanges";
import { createTaskIndex } from "./taskIndex";
import { convertToTask, moveTasksToList, shiftTasks } from "./taskMoves";
import { validateTaskChange } from "./taskValidation";

function family() {
  const parent = makeTask({ title: "Parent" });
  const open = makeTask({ title: "Open", parentId: parent.id });
  const done = makeTask({
    title: "Done",
    parentId: parent.id,
    completedAt: NOW.toISOString(),
  });
  const past = makeBlock(parent, new Date(2027, 0, 14, 9));
  const current = makeBlock(parent, new Date(2027, 0, 14, 11, 30));
  const future = makeBlock(parent, new Date(2027, 0, 14, 12, 1));

  return {
    parent,
    open,
    done,
    future,
    index: makeIndex({ tasks: [parent, open, done], blocks: [past, current, future] }),
  };
}

it("completes a task with its open subtasks and frees only future time", () => {
  const { parent, open, done, future, index } = family();
  const change = completeTasks(index, [parent.id], NOW);

  expect(validateTaskChange(change)).toBeNull();
  expect(change.removedBlocks).toEqual([future.id]);
  expect(change.tasks?.map((task) => [task.id, task.completedWithParent])).toEqual([
    [parent.id, false],
    [open.id, true],
  ]);

  const after = createTaskIndex(applyTaskChange(index.data, change), index.today);
  const reopened = reopenTasks(after, [parent.id], NOW).tasks ?? [];
  expect(reopened.map((task) => task.id)).toEqual([parent.id, open.id]);
  expect(applyTaskChange(after.data, { tasks: reopened }).tasks.get(done.id)).toEqual(done);

  const undone = applyTaskChange(after.data, diffTaskData(after.data, index.data));
  expect(undone).toEqual(index.data);
});

it("reopens the task of a reopened subtask and nothing else", () => {
  const { parent, open, done, index } = family();
  const completed = applyTaskChange(index.data, completeTasks(index, [parent.id], NOW));
  const after = createTaskIndex(completed, index.today);
  const data = applyTaskChange(completed, reopenTasks(after, [done.id], NOW));

  expect(data.tasks.get(parent.id)?.completedAt).toBeNull();
  expect(data.tasks.get(done.id)?.completedAt).toBeNull();
  expect(data.tasks.get(open.id)).toMatchObject({ completedWithParent: false });
  expect(data.tasks.get(open.id)?.completedAt).not.toBeNull();
});

it("moving to Someday clears the date and future time", () => {
  const { parent, future, index } = family();
  const change = setSomeday(index, [parent.id], NOW);

  expect(change.tasks?.[0]).toMatchObject({ someday: true, scheduledDate: null });
  expect(change.removedBlocks).toEqual([future.id]);
});

it("places new tasks after another one and renumbers only without a gap", () => {
  const first = makeTask({ position: 10 });
  const second = makeTask({ position: 12 });
  const third = makeTask({ position: 13 });
  const index = makeIndex({ tasks: [first, second, third] });

  expect(createTask(index, { title: "New" }, NOW, first.id)).toMatchObject([{ position: 11 }]);
  expect(createTask(index, { title: "New" }, NOW)).toMatchObject([{ position: 1037 }]);
  const renumbered = createTask(index, { title: "New" }, NOW, second.id);
  expect(renumbered.map((task) => task.position)).toEqual([1024, 2048, 3072, 4096]);
  expect(renumbered[2].title).toBe("New");
});

it("moves tasks over visible siblings", () => {
  const tasks = [1, 2, 3, 4].map((position) => makeTask({ position: position * 100 }));
  const [first, hidden, third, fourth] = tasks;
  const index = makeIndex({ tasks });
  const visible = [first.id, third.id, fourth.id];
  const order = (moved: typeof tasks) =>
    [...applyTaskChange(index.data, { tasks: moved }).tasks.values()]
      .sort((a, b) => a.position - b.position)
      .map((task) => tasks.findIndex(({ id }) => id === task.id) + 1);

  expect(order(shiftTasks(index, [first.id], visible, 1))).toEqual([2, 3, 1, 4]);
  expect(order(shiftTasks(index, [third.id, fourth.id], visible, -1))).toEqual([3, 4, 1, 2]);
  expect(shiftTasks(index, [first.id], visible, -1)).toEqual([]);
  expect(hidden.position).toBe(200);
});

it("duplicates subtasks as open tasks without time blocks", () => {
  const { parent, index } = family();
  const copies = duplicateTasks(index, [parent.id], NOW);

  expect(validateTaskChange({ tasks: copies })).toBeNull();
  expect(copies.map((task) => task.title)).toEqual(["Parent", "Open", "Done"]);
  expect(copies.every((task) => !task.completedAt && !index.data.tasks.has(task.id))).toBe(true);
  expect(copies[1].parentId).toBe(copies[0].id);
});

it("moves tasks to the end of a list and turns a subtask into a task", () => {
  const work = makeList("Work");
  const listed = makeTask({ listId: work.id, position: 5000 });
  const child = makeTask({ parentId: listed.id });
  const loose = makeTask({ position: 1 });
  const index = makeIndex({ lists: [work], tasks: [listed, child, loose] });

  expect(moveTasksToList(index, [loose.id], work.id, NOW)).toMatchObject([
    { listId: work.id, position: 6024 },
  ]);
  expect(convertToTask(index, child.id, NOW)).toMatchObject([
    { parentId: null, listId: work.id, position: 6024 },
  ]);
  expect(editTasks(index, [loose.id], { priority: 0 }, NOW)).toEqual([]);
});
