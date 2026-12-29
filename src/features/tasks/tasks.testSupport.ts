import { createTaskData } from "./store/taskData";
import type { Task, TaskList, TaskPage, TaskTimeBlock } from "./task.types";
import { createTaskIndex } from "./utils/taskIndex";

export const TODAY = "2027-01-14";
export const NOW = new Date(2027, 0, 14, 12);

let sequence = 0;

export function testId(): string {
  sequence += 1;
  return `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`;
}

export function makeTask(patch: Partial<Task> = {}): Task {
  const id = testId();

  return {
    id,
    listId: null,
    parentId: null,
    title: `Task ${sequence}`,
    notes: "",
    priority: 0,
    dueDate: null,
    scheduledDate: null,
    someday: false,
    estimateMinutes: null,
    tags: [],
    position: sequence * 1024,
    completedAt: null,
    completedWithParent: false,
    createdAt: "2027-01-01T08:00:00.000Z",
    updatedAt: "2027-01-01T08:00:00.000Z",
    ...patch,
  };
}

export function makeBlock(task: Task, start: Date, minutes = 60): TaskTimeBlock {
  return {
    id: testId(),
    taskId: task.id,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
  };
}

export function makeList(name: string): TaskList {
  return { id: testId(), name, color: "#336699", icon: "list", position: sequence };
}

export function makeIndex(page: Partial<TaskPage>, today = TODAY) {
  return createTaskIndex(createTaskData({ lists: [], tasks: [], blocks: [], ...page }), today);
}
