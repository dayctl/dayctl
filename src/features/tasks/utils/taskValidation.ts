import { isCalendarDate } from "../../../shared/calendarDate";
import type { Task, TaskChange, TaskList, TaskTimeBlock } from "../task.types";

export const TASK_TITLE_LIMIT = 500;
export const TASK_NOTES_LIMIT = 20_000;
export const TASK_LIST_NAME_LIMIT = 200;
export const TASK_TAG_LIMIT = 50;
export const TASK_ESTIMATE = { min: 5, max: 1440 } as const;
const TASK_BLOCK_LIMIT = 24 * 60 * 60_000;

const IDENTIFIER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DATE_MESSAGE = "Invalid task date or time.";
const TAG_MESSAGE = "Tags are single words of up to 50 characters.";
const IDENTIFIER_MESSAGE = "Invalid task identifier.";

function isTimestamp(value: string): boolean {
  const time = Date.parse(value);

  return !Number.isNaN(time) && new Date(time).toISOString() === value;
}

function isText(value: string, limit: number): boolean {
  return value.length > 0 && value.trim() === value && value.length <= limit;
}

export function cleanTag(text: string): string {
  return text.trim().replace(/^#/, "").normalize("NFC");
}

export function isTaskTag(value: string): boolean {
  return isText(value, TASK_TAG_LIMIT) && !/[\s,#]/u.test(value);
}

export function validateTask(task: Task): string | null {
  const identifiers = [task.id, task.listId, task.parentId];
  const dates = [task.dueDate, task.scheduledDate];
  const times = [task.completedAt, task.createdAt, task.updatedAt];

  if (!identifiers.every((id) => id === null || IDENTIFIER.test(id))) return IDENTIFIER_MESSAGE;
  if (!task.title.trim()) return "Task title is required.";
  if (!isText(task.title, TASK_TITLE_LIMIT)) return "Task title cannot exceed 500 characters.";
  if (task.notes.length > TASK_NOTES_LIMIT) return "Notes cannot exceed 20000 characters.";
  if (![0, 1, 2, 3].includes(task.priority)) return "Choose a valid priority.";
  if (!dates.every((date) => date === null || isCalendarDate(date))) return DATE_MESSAGE;
  if (task.someday && task.scheduledDate) return "A Someday task cannot have a scheduled date.";
  if (
    task.estimateMinutes !== null &&
    (task.estimateMinutes < TASK_ESTIMATE.min || task.estimateMinutes > TASK_ESTIMATE.max)
  ) {
    return "An estimate is between 5 minutes and 24 hours.";
  }
  if (
    new Set(task.tags.map((tag) => tag.toLowerCase())).size !== task.tags.length ||
    !task.tags.every(isTaskTag)
  ) {
    return TAG_MESSAGE;
  }
  if (!Number.isInteger(task.position) || task.position < 0) return "Invalid position.";
  if (!times.every((time) => time === null || isTimestamp(time))) return DATE_MESSAGE;

  return task.parentId === null ? validateTopLevel(task) : validateSubtask(task);
}

function validateTopLevel(task: Task): string | null {
  return task.completedWithParent ? "Only a subtask is completed with its task." : null;
}

function validateSubtask(task: Task): string | null {
  if (
    task.listId ||
    task.someday ||
    task.priority ||
    task.dueDate ||
    task.scheduledDate ||
    task.estimateMinutes ||
    task.tags.length
  ) {
    return "A subtask only has a title, notes and completion.";
  }

  return task.completedWithParent && !task.completedAt
    ? "Only a completed subtask is completed with its task."
    : null;
}

export function validateTaskBlock(block: TaskTimeBlock): string | null {
  if (!IDENTIFIER.test(block.id) || !IDENTIFIER.test(block.taskId)) return IDENTIFIER_MESSAGE;
  if (!isTimestamp(block.startsAt) || !isTimestamp(block.endsAt)) return DATE_MESSAGE;

  const length = Date.parse(block.endsAt) - Date.parse(block.startsAt);

  return length > 0 && length <= TASK_BLOCK_LIMIT ? null : "A time block lasts up to 24 hours.";
}

export function validateTaskList(list: TaskList, others: Iterable<TaskList> = []): string | null {
  if (!isText(list.name, TASK_LIST_NAME_LIMIT)) return "Enter a list name of up to 200 characters.";

  const name = list.name.toLowerCase();
  for (const other of others) {
    if (other.id !== list.id && other.name.toLowerCase() === name) {
      return "A list with this name already exists.";
    }
  }

  return null;
}

export function validateTaskChange(change: TaskChange): string | null {
  const messages = [
    ...(change.tasks ?? []).map(validateTask),
    ...(change.blocks ?? []).map(validateTaskBlock),
    ...(change.lists ?? []).map((list) => validateTaskList(list)),
  ];

  return messages.find((message) => message !== null) ?? null;
}
