import { rankSearchFields } from "../../../app/search/searchRanking";
import { tokenizeSearchQuery } from "../../../app/search/searchText";
import type { Task } from "../task.types";
import { formatDayPhrase } from "./taskDates";
import type { TaskIndex } from "./taskIndex";

interface TaskMatch {
  score: number;
  task: Task;
}

export function searchTasks({ data }: TaskIndex, query: string, limit: number): TaskMatch[] {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0) return [];

  return [...data.tasks.values()]
    .flatMap((task) => {
      const score = rankSearchFields(
        [
          { value: task.title, weight: 2 },
          { value: task.tags.join(" "), weight: 1 },
          { value: task.notes, weight: 0.5 },
        ],
        tokens,
      );

      return score === null ? [] : [{ task, score: task.completedAt ? score / 2 : score }];
    })
    .sort((first, second) => second.score - first.score)
    .slice(0, limit);
}

export function describeFoundTask({ data, today }: TaskIndex, task: Task): string {
  const parent = data.tasks.get(task.parentId ?? "");

  return [
    parent?.title,
    data.lists.get((parent ?? task).listId ?? "")?.name,
    task.completedAt && "Completed",
    !task.completedAt && task.dueDate && formatDayPhrase("due", task.dueDate, today),
    task.someday && "Someday",
  ]
    .filter(Boolean)
    .join(" · ");
}
