import { AlignLeft, Flag } from "lucide-react";

import type { TaskRowDetail } from "../../../../app/preferences/taskPreferences";
import { getDateKey } from "../../../../shared/calendarDate";
import type { TimeFormat } from "../../../../shared/formatters";
import { formatDuration } from "../../../../shared/formatters";
import type { Task, TaskList, TaskTimeBlock } from "../../task.types";
import { formatBlockTimes, formatShortDay } from "../../utils/taskDates";
import { isOverdue } from "../../utils/taskIndex";
import { TaskListIcon } from "../TaskListIcon";
import "./TaskRowDetails.css";

interface TaskRowDetailsProps {
  task: Task;
  block: TaskTimeBlock | null;
  subtasksDone: number;
  subtasksTotal: number;
  today: string;
  knownDay: string | null;
  timeFormat: TimeFormat;
  shown: readonly TaskRowDetail[];
  list: TaskList | null;
  parent: string | null;
}

export function TaskRowDetails({
  task,
  block,
  subtasksDone,
  subtasksTotal,
  today,
  knownDay,
  timeFormat,
  shown,
  list,
  parent,
}: TaskRowDetailsProps) {
  const day = block
    ? getDateKey(new Date(block.startsAt))
    : task.completedAt
      ? null
      : task.scheduledDate;

  return (
    <span className="task-row__details">
      {parent && <span className="truncate">{parent}</span>}
      {task.notes && (
        <AlignLeft
          className="task-row__extra size-icon-sm shrink-0"
          role="img"
          aria-label="Has notes"
        />
      )}
      {subtasksTotal > 0 && shown.includes("subtasks") && (
        <span className="task-row__extra" aria-label={`${subtasksDone} of ${subtasksTotal} done`}>
          {subtasksDone}/{subtasksTotal}
        </span>
      )}
      {task.estimateMinutes && !block && shown.includes("estimate") && (
        <span className="task-row__extra">{formatDuration(task.estimateMinutes)}</span>
      )}
      {shown.includes("tags") &&
        task.tags.map((tag) => (
          <span key={tag} className="task-row__tag">
            #{tag}
          </span>
        ))}
      {list && shown.includes("list") && (
        <span className="task-row__list">
          <TaskListIcon list={list} className="size-icon-sm" />
          {list.name}
        </span>
      )}
      {task.dueDate && shown.includes("due") && (
        <span data-overdue={isOverdue(task, today) || undefined} className="task-row__due">
          <Flag aria-hidden="true" />
          <span className="sr-only">due </span>
          {formatShortDay(task.dueDate, today)}
        </span>
      )}
      {day && shown.includes("schedule") && (day !== knownDay || block) && (
        <span className="task-row__when">
          {day !== knownDay && <span>{formatShortDay(day, today)}</span>}
          {block && <time dateTime={block.startsAt}>{formatBlockTimes(block, timeFormat)}</time>}
        </span>
      )}
    </span>
  );
}
