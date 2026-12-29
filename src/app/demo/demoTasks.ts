import type { Task, TaskChange, TaskTimeBlock } from "../../features/tasks/task.types";
import { addDays, getDateKey } from "../../shared/calendarDate";
import { DEMO_LISTS, DEMO_TASKS } from "./demoTaskTemplates";

export function buildDemoTasks(reference: Date): TaskChange {
  const dayKey = (offset: number) => getDateKey(addDays(reference, offset));
  const at = (offset: number, minute: number) => {
    const date = addDays(reference, offset);
    date.setHours(0, minute, 0, 0);
    return date.toISOString();
  };
  const ids = new Map(DEMO_LISTS.map(({ id }) => [id, crypto.randomUUID()]));
  const createdAt = at(-7, 9 * 60);
  const tasks: Task[] = [];
  const blocks: TaskTimeBlock[] = [];

  function add(source: Partial<Task> & { title: string }, position: number): string {
    const id = crypto.randomUUID();
    tasks.push({
      listId: null,
      parentId: null,
      notes: "",
      priority: 0,
      dueDate: null,
      scheduledDate: null,
      someday: false,
      estimateMinutes: null,
      tags: [],
      completedAt: null,
      completedWithParent: false,
      createdAt,
      updatedAt: createdAt,
      ...source,
      id,
      position,
    });
    return id;
  }

  DEMO_TASKS.forEach(
    ({ list, due, day, done, blocks: planned = [], subtasks = [], ...source }, index) => {
      const id = add(
        {
          ...source,
          listId: ids.get(list ?? "") ?? null,
          dueDate: due === undefined ? null : dayKey(due),
          scheduledDate: day === undefined ? null : dayKey(day),
          completedAt: done === undefined ? null : at(-done, 16 * 60),
        },
        (index + 1) * 1024,
      );
      subtasks.forEach((subtask, order) =>
        add(
          {
            title: subtask.title,
            parentId: id,
            completedAt: subtask.done ? at(-1, 11 * 60) : null,
          },
          (order + 1) * 1024,
        ),
      );
      for (const [offset, start, minutes] of planned) {
        const [hour, minute] = start.split(":").map(Number);
        const from = hour * 60 + minute;

        blocks.push({
          id: crypto.randomUUID(),
          taskId: id,
          startsAt: at(offset, from),
          endsAt: at(offset, from + minutes),
        });
      }
    },
  );

  return {
    lists: DEMO_LISTS.map((list) => ({ ...list, id: ids.get(list.id) ?? list.id })),
    tasks,
    blocks,
  };
}
