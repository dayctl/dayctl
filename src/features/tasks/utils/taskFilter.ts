import { addDays, calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type { Task, TaskPriority } from "../task.types";
import type { DateChoices, TaskToken, TaskTokenValue } from "./taskTokens";
import { hasTag } from "./taskViews";

export const TASK_PRIORITIES = ["none", "low", "medium", "high"] as const;

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  0: "None",
  1: "Low",
  2: "Medium",
  3: "High",
};

export function parseTaskPriority(text: string): TaskPriority | null {
  const value = text.trim().toLowerCase();
  if (!value) return null;

  const index = /^[0-3]$/.test(value)
    ? Number(value)
    : TASK_PRIORITIES.findIndex((name) => name.startsWith(value));

  return index < 0 ? null : (index as TaskPriority);
}

const DATE_FILTERS = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Today" },
  { value: "week", label: "Next 7 days" },
  { value: "none", label: "No date" },
] as const;

export const getDateFilters: DateChoices = (query) =>
  DATE_FILTERS.filter(({ label }) => label.toLowerCase().startsWith(query.trim().toLowerCase()));

function matchesDate(task: Task, value: string, today: string): boolean {
  const days = [task.dueDate, task.scheduledDate].filter((day) => day !== null);
  const last = getDateKey(addDays(calendarDateToLocalDate(today), 6));

  switch (value) {
    case "overdue":
      return !task.completedAt && task.dueDate !== null && task.dueDate < today;
    case "today":
      return days.includes(today);
    case "week":
      return days.some((day) => day >= today && day <= last);
    default:
      return days.length === 0;
  }
}

function createTokenTest({ kind, value }: TaskToken, today: string): (task: Task) => boolean {
  switch (kind) {
    case "list":
      return (task) => task.listId === value;
    case "tag":
      return (task) => hasTag(task, value);
    case "priority":
      return (task) => task.priority === parseTaskPriority(value);
    case "date":
      return (task) => matchesDate(task, value, today);
  }
}

export function isFiltering(filter: TaskTokenValue | null): filter is TaskTokenValue {
  return filter !== null && (filter.tokens.length > 0 || filter.text.trim() !== "");
}

export function createTaskFilter(
  text: string,
  tokens: readonly TaskToken[] = [],
  today = "",
): ((task: Task) => boolean) | null {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0 && tokens.length === 0) return null;

  const matchers = words.map((word) => {
    if (word.startsWith("#") && word.length > 1) {
      const tag = word.slice(1);
      return (task: Task) => task.tags.some((other) => other.toLowerCase().startsWith(tag));
    }

    const priority = word.startsWith("!") ? parseTaskPriority(word.slice(1)) : null;
    if (priority !== null) return (task: Task) => task.priority === priority;

    return (task: Task) =>
      task.title.toLowerCase().includes(word) ||
      task.notes.toLowerCase().includes(word) ||
      hasTag(task, word);
  });

  const tests = [...matchers, ...tokens.map((token) => createTokenTest(token, today))];

  return (task) => tests.every((test) => test(task));
}
