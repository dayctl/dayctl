import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import { addCalendarDays } from "../../events/utils/eventDate";
import { createTaskItemId, parseTaskItemId } from "../../events/utils/taskItem";
import type { Task, TaskTimeBlock } from "../task.types";
import type { TaskActions } from "./taskActions";
import { formatLongDay } from "./taskDates";
import type { TaskIndex } from "./taskIndex";

interface TaskCalendarItemOptions {
  startDate: string;
  endDate: string;
  blocks: boolean;
  dueDates: boolean;
}

export function getTaskCalendarId(listId: string | null): string {
  return `task-list:${listId ?? "none"}`;
}

function describeTask(task: Task) {
  return {
    title: task.title,
    calendarId: getTaskCalendarId(task.listId),
    task: { id: task.id, completed: task.completedAt !== null },
  };
}

function createBlockItem(task: Task, block: TaskTimeBlock): CalendarEvent {
  return {
    ...describeTask(task),
    id: createTaskItemId("block", block.id),
    startsAt: block.startsAt,
    endsAt: block.endsAt,
  };
}

function createDueItem(task: Task, dueDate: string): CalendarEvent {
  return {
    ...describeTask(task),
    id: createTaskItemId("due", task.id),
    allDay: true,
    startsAt: dueDate,
    endsAt: addCalendarDays(dueDate, 1),
  };
}

export function createDraggedTask(task: Task, duration: number, now: Date): CalendarEvent {
  const minutes = task.estimateMinutes ?? duration;

  return {
    ...describeTask(task),
    id: createTaskItemId("new", task.id),
    startsAt: now.toISOString(),
    endsAt: new Date(now.getTime() + minutes * 60_000).toISOString(),
  };
}

export function createPlannedItem(
  task: Task,
  { date, minute, duration }: { date: string; minute: number; duration: number },
): CalendarEvent {
  const start = calendarDateToLocalDate(date);
  start.setHours(0, minute, 0, 0);

  return createDraggedTask({ ...task, estimateMinutes: duration }, duration, start);
}

export function getTaskCalendarItems(
  index: TaskIndex,
  { startDate, endDate, blocks, dueDates }: TaskCalendarItemOptions,
): CalendarEvent[] {
  const { tasks } = index.data;
  const from = calendarDateToLocalDate(startDate).getTime();
  const to = calendarDateToLocalDate(endDate).getTime();
  const items: CalendarEvent[] = [];

  if (blocks) {
    for (const block of index.data.blocks.values()) {
      const task = tasks.get(block.taskId);
      if (task && Date.parse(block.startsAt) < to && Date.parse(block.endsAt) > from) {
        items.push(createBlockItem(task, block));
      }
    }
  }
  if (dueDates) {
    for (const task of index.top) {
      if (task.completedAt || !task.dueDate) continue;
      if (task.dueDate >= startDate && task.dueDate < endDate) {
        items.push(createDueItem(task, task.dueDate));
      }
    }
  }

  return items;
}

export function saveTaskItem(
  actions: TaskActions,
  item: CalendarEvent,
  input: CreateEventInput,
): string | null {
  const target = parseTaskItemId(item.id);
  if (!target || !item.task) return null;

  if (target.kind === "due") {
    if (!input.allDay) return null;
    actions.edit([target.id], { dueDate: input.startsAt }, "Due date");
    return "Due date changed";
  }
  if (target.kind === "block") {
    const { startsAt, endsAt } = input;
    actions.editBlock({ id: target.id, taskId: item.task.id, startsAt, endsAt });
    return "Time block moved";
  }
  if (input.allDay) {
    actions.schedule([target.id], input.startsAt);
    return `Scheduled for ${formatLongDay(input.startsAt)}`;
  }

  const start = new Date(input.startsAt);
  const block = actions.addBlock(target.id, {
    date: getDateKey(start),
    minute: start.getHours() * 60 + start.getMinutes(),
    duration: (Date.parse(input.endsAt) - start.getTime()) / 60_000,
  });

  return block && "Task scheduled";
}

export function removeTaskItem(actions: TaskActions, item: CalendarEvent): void {
  const target = parseTaskItemId(item.id);

  if (target?.kind === "block") actions.removeBlock(target.id);
  if (target?.kind === "due") actions.edit([target.id], { dueDate: null }, "Due date");
}
