import { memo } from "react";
import { Flag } from "lucide-react";

import { moveRegionFocus } from "../../../../app/keyboard/regions";
import { formatDuration } from "../../../../shared/formatters";
import { TaskCheckbox } from "../../../tasks/components/TaskCheckbox";
import type { Task } from "../../../tasks/task.types";
import { formatShortDay } from "../../../tasks/utils/taskDates";

interface CalendarSidebarTaskProps {
  task: Task;
  today: string;
  onOpen: (id: string) => void;
  onToggle: (ids: readonly string[]) => void;
}

export const CalendarSidebarTask = memo(function CalendarSidebarTask({
  task,
  today,
  onOpen,
  onToggle,
}: CalendarSidebarTaskProps) {
  return (
    <div className="calendar-sidebar__task" role="listitem" data-task-drag={task.id}>
      <TaskCheckbox task={task} tabIndex={-1} onToggle={onToggle} />
      <button
        type="button"
        className="calendar-sidebar__task-title"
        title={task.title}
        data-region-item
        onKeyDown={(event) => {
          if (event.key !== " ") return;
          event.preventDefault();
          moveRegionFocus(event.currentTarget);
          onToggle([task.id]);
        }}
        onClick={() => onOpen(task.id)}
      >
        <span className="min-w-0 flex-1 truncate">{task.title}</span>
        {task.dueDate ? (
          <span
            className="calendar-sidebar__task-meta"
            data-overdue={task.dueDate < today || undefined}
          >
            <Flag aria-hidden="true" />
            <span className="sr-only">Due </span>
            {formatShortDay(task.dueDate, today)}
          </span>
        ) : (
          task.estimateMinutes && (
            <span className="calendar-sidebar__task-meta">
              {formatDuration(task.estimateMinutes)}
            </span>
          )
        )}
      </button>
    </div>
  );
});
