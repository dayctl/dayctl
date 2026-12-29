import { expect, it, vi } from "vitest";

import { createTaskItemId } from "../../events/utils/taskItem";
import { makeBlock, makeIndex, makeList, makeTask, NOW } from "../tasks.testSupport";
import type { TaskActions } from "./taskActions";
import {
  createDraggedTask,
  getTaskCalendarId,
  getTaskCalendarItems,
  removeTaskItem,
  saveTaskItem,
} from "./taskCalendarItems";

const range = { startDate: "2027-01-14", endDate: "2027-01-15", blocks: true, dueDates: true };

function createActions() {
  return {
    edit: vi.fn(),
    editBlock: vi.fn(),
    schedule: vi.fn(),
    addBlock: vi.fn(() => ({})),
    removeBlock: vi.fn(),
  };
}

const asActions = (actions: ReturnType<typeof createActions>) => actions as unknown as TaskActions;

it("shows blocks that touch the range, including blocks that cross midnight", () => {
  const list = makeList("Work");
  const task = makeTask({ listId: list.id });
  const crossing = makeBlock(task, new Date(2027, 0, 13, 23), 120);
  const late = makeBlock(task, new Date(2027, 0, 14, 23, 30), 60);
  const before = makeBlock(task, new Date(2027, 0, 13, 23), 60);
  const after = makeBlock(task, new Date(2027, 0, 15), 60);
  const index = makeIndex({
    lists: [list],
    tasks: [task],
    blocks: [crossing, late, before, after],
  });
  const items = getTaskCalendarItems(index, range);

  expect(items.map(({ id }) => id)).toEqual([
    createTaskItemId("block", crossing.id),
    createTaskItemId("block", late.id),
  ]);
  expect(items[0]).toMatchObject({
    calendarId: getTaskCalendarId(list.id),
    startsAt: crossing.startsAt,
    endsAt: crossing.endsAt,
    task: { id: task.id, completed: false },
  });
});

it("shows due dates as one all-day item and hides them for completed tasks", () => {
  const due = makeTask({ dueDate: "2027-01-14" });
  const done = makeTask({ dueDate: "2027-01-14", completedAt: NOW.toISOString() });
  const later = makeTask({ dueDate: "2027-01-15" });
  const index = makeIndex({ tasks: [due, done, later] });

  expect(getTaskCalendarItems(index, range)).toMatchObject([
    {
      id: createTaskItemId("due", due.id),
      allDay: true,
      startsAt: "2027-01-14",
      endsAt: "2027-01-15",
    },
  ]);
});

it("respects both visibility preferences", () => {
  const task = makeTask({ dueDate: "2027-01-14" });
  const index = makeIndex({ tasks: [task], blocks: [makeBlock(task, NOW)] });

  expect(getTaskCalendarItems(index, { ...range, blocks: false })).toHaveLength(1);
  expect(getTaskCalendarItems(index, { ...range, dueDates: false })).toHaveLength(1);
  expect(getTaskCalendarItems(index, { ...range, blocks: false, dueDates: false })).toEqual([]);
});

it("saves a moved block without changing its task", () => {
  const actions = createActions();
  const task = makeTask();
  const block = makeBlock(task, NOW);
  const [item] = getTaskCalendarItems(makeIndex({ tasks: [task], blocks: [block] }), range);
  const moved = {
    ...item,
    startsAt: "2027-01-20T09:00:00.000Z",
    endsAt: "2027-01-20T10:00:00.000Z",
  };

  expect(saveTaskItem(asActions(actions), item, moved)).toBe("Time block moved");
  expect(actions.editBlock).toHaveBeenCalledWith({
    ...block,
    startsAt: moved.startsAt,
    endsAt: moved.endsAt,
  });
  expect(actions.edit).not.toHaveBeenCalled();
});

it("keeps a due date a calendar date", () => {
  const actions = createActions();
  const task = makeTask({ dueDate: "2027-01-14" });
  const [item] = getTaskCalendarItems(makeIndex({ tasks: [task] }), range);

  expect(saveTaskItem(asActions(actions), item, { ...item, startsAt: "2027-01-16" })).toBeTruthy();
  expect(actions.edit).toHaveBeenCalledWith([task.id], { dueDate: "2027-01-16" }, "Due date");
  expect(
    saveTaskItem(asActions(actions), item, { ...item, allDay: false, startsAt: NOW.toISOString() }),
  ).toBeNull();
  expect(actions.edit).toHaveBeenCalledTimes(1);
});

it("creates a block or a scheduled date from a dragged task", () => {
  const actions = createActions();
  const task = makeTask({ estimateMinutes: 45 });
  const item = createDraggedTask(task, 60, NOW);

  saveTaskItem(asActions(actions), item, item);
  expect(actions.addBlock).toHaveBeenCalledWith(task.id, {
    date: "2027-01-14",
    minute: 720,
    duration: 45,
  });

  const day = { ...item, allDay: true, startsAt: "2027-01-18", endsAt: "2027-01-19" };
  expect(saveTaskItem(asActions(actions), item, day)).toContain("Scheduled for");
  expect(actions.schedule).toHaveBeenCalledWith([task.id], "2027-01-18");
});

it("removes only the block or the due date", () => {
  const actions = createActions();
  const task = makeTask({ dueDate: "2027-01-14" });
  const block = makeBlock(task, NOW);
  const items = getTaskCalendarItems(makeIndex({ tasks: [task], blocks: [block] }), range);

  items.forEach((item) => removeTaskItem(asActions(actions), item));
  expect(actions.removeBlock).toHaveBeenCalledExactlyOnceWith(block.id);
  expect(actions.edit).toHaveBeenCalledExactlyOnceWith([task.id], { dueDate: null }, "Due date");
});
