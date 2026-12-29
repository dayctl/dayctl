import { applyTaskChange, EMPTY_TASK_DATA } from "./store/taskData";
import type { Task, TaskPage } from "./task.types";
import { COMPLETED_PAGE_SIZE } from "./taskRepository";
import type { TaskRepository } from "./taskRepository";
import { validateTaskChange } from "./utils/taskValidation";
import { hasTag, isSameTag } from "./utils/taskViews";
import { calendarDateToLocalDate } from "../../shared/calendarDate";

export function createMemoryTaskRepository(): TaskRepository {
  let data = EMPTY_TASK_DATA;

  function page(tasks: readonly Task[], lists = false): TaskPage {
    const ids = new Set(tasks.map((task) => task.id));

    return {
      lists: lists ? [...data.lists.values()] : [],
      tasks,
      blocks: [...data.blocks.values()].filter((block) => ids.has(block.taskId)),
    };
  }

  function withSubtasks(tasks: readonly Task[]): Task[] {
    return tasks.flatMap((task) => [
      task,
      ...[...data.tasks.values()].filter((child) => child.parentId === task.id),
    ]);
  }

  function parentIsOpen(task: Task): boolean {
    return Boolean(task.parentId && !data.tasks.get(task.parentId)?.completedAt);
  }

  return {
    listOpen: () =>
      Promise.resolve(
        page(
          [...data.tasks.values()].filter((task) => !task.completedAt || parentIsOpen(task)),
          true,
        ),
      ),
    listCompleted: ({ query = "", before }) => {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const found = [...data.tasks.values()]
        .filter((task) => task.completedAt && (!task.parentId || parentIsOpen(task)))
        .filter((task) =>
          words.every((word) => `${task.title}\n${task.notes}`.toLowerCase().includes(word)),
        )
        .sort((a, b) => (`${b.completedAt}${b.id}` < `${a.completedAt}${a.id}` ? -1 : 1))
        .filter(
          (task) =>
            !before || `${task.completedAt}${task.id}` < `${before.completedAt}${before.id}`,
        )
        .slice(0, COMPLETED_PAGE_SIZE);

      return Promise.resolve(page(withSubtasks(found)));
    },
    listRange: ({ startDate, endDate }) => {
      const start = calendarDateToLocalDate(startDate).toISOString();
      const end = calendarDateToLocalDate(endDate).toISOString();
      const ids = new Set(
        [...data.blocks.values()]
          .filter((block) => block.startsAt < end && block.endsAt > start)
          .map((block) => block.taskId),
      );
      const found = [...data.tasks.values()].filter((task) => task.completedAt && ids.has(task.id));

      return Promise.resolve(page(withSubtasks(found)));
    },
    change: (change) => {
      const message = validateTaskChange(change);
      if (message) return Promise.reject(new Error(message));

      data = applyTaskChange(data, change);
      return Promise.resolve();
    },
    renameTag: (from, to) => {
      const tasks = [...data.tasks.values()]
        .filter((task) => hasTag(task, from))
        .map((task) => ({
          ...task,
          tags: [
            ...task.tags.filter((tag) => !isSameTag(tag, from) && !(to && isSameTag(tag, to))),
            ...(to ? [to] : []),
          ],
        }));
      data = applyTaskChange(data, { tasks });
      return Promise.resolve();
    },
    openLink: (_, url) => {
      window.open(url, "_blank", "noopener,noreferrer");
      return Promise.resolve();
    },
  };
}
