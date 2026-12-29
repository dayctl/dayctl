import { memo } from "react";
import type { MouseEvent } from "react";
import { ChevronRight, Ellipsis } from "lucide-react";

import type { TaskRowDetail } from "../../../../app/preferences/taskPreferences";
import type { TimeFormat } from "../../../../shared/formatters";
import type { Task, TaskList, TaskTimeBlock } from "../../task.types";
import { TASK_PRIORITIES } from "../../utils/taskFilter";
import { TaskCheckbox } from "../TaskCheckbox";
import { TaskTitleField } from "../TaskTitleField";
import { TaskRowDetails } from "./TaskRowDetails";
import "./TaskListRow.css";

export interface TaskRowHandlers {
  onSelect: (id: string, event: MouseEvent) => void;
  onOpen: () => void;
  onToggle: (ids: readonly string[]) => void;
  onExpand: (id: string, open: boolean) => void;
  onRename: (id: string, title: string) => void;
  onEndEditing: () => void;
  onMenu: (id: string, event: MouseEvent) => void;
}

interface TaskListRowProps extends TaskRowHandlers {
  task: Task;
  depth: 0 | 1;
  block: TaskTimeBlock | null;
  subtasksDone: number;
  subtasksTotal: number;
  expanded: boolean;
  position: number;
  selected: boolean;
  current: boolean;
  editing: boolean;
  today: string;
  knownDay: string | null;
  timeFormat: TimeFormat;
  shownDetails: readonly TaskRowDetail[];
  list: TaskList | null;
  parent: string | null;
}

export const TaskListRow = memo(function TaskListRow({
  task,
  depth,
  block,
  subtasksDone,
  subtasksTotal,
  expanded,
  position,
  selected,
  current,
  editing,
  today,
  knownDay,
  timeFormat,
  shownDetails,
  list,
  parent,
  onSelect,
  onOpen,
  onToggle,
  onExpand,
  onRename,
  onEndEditing,
  onMenu,
}: TaskListRowProps) {
  return (
    <div
      role="row"
      id={`task-${task.id}`}
      className="task-row"
      data-task-id={task.id}
      data-task-parent={task.parentId ?? undefined}
      data-depth={depth}
      data-current={current || undefined}
      data-completed={task.completedAt !== null || undefined}
      aria-rowindex={position}
      aria-level={depth + 1}
      aria-selected={selected}
      aria-expanded={subtasksTotal > 0 ? expanded : undefined}
      tabIndex={current ? 0 : -1}
      onClick={(event) => onSelect(task.id, event)}
      onDoubleClick={onOpen}
      onContextMenu={(event) => onMenu(task.id, event)}
    >
      <span role="gridcell" className="task-row__lead">
        {subtasksTotal > 0 ? (
          <button
            type="button"
            className="task-row__disclosure"
            tabIndex={-1}
            aria-label={expanded ? "Hide subtasks" : "Show subtasks"}
            data-open={expanded}
            onClick={(event) => {
              event.stopPropagation();
              onExpand(task.id, !expanded);
            }}
          >
            <ChevronRight className="size-icon-sm" aria-hidden="true" />
          </button>
        ) : (
          <span className="task-row__disclosure" />
        )}
        <TaskCheckbox task={task} onToggle={onToggle} tabIndex={-1} />
      </span>
      <span role="gridcell" className="task-row__title">
        {editing ? (
          <TaskTitleField
            label="Task title"
            initial={task.title}
            onCommit={(title) => {
              onRename(task.id, title);
              return false;
            }}
            onCancel={onEndEditing}
          />
        ) : (
          <>
            {task.priority > 0 && (
              <span
                className="task-row__priority"
                data-priority={TASK_PRIORITIES[task.priority]}
                aria-hidden="true"
              >
                {"!".repeat(task.priority)}
              </span>
            )}
            <span className="task-row__text" title={task.title}>
              {task.title}
            </span>
          </>
        )}
      </span>
      {!editing && depth === 0 && (
        <span role="gridcell" className="task-row__meta">
          <TaskRowDetails
            task={task}
            block={block}
            subtasksDone={subtasksDone}
            subtasksTotal={subtasksTotal}
            today={today}
            knownDay={knownDay}
            timeFormat={timeFormat}
            shown={shownDetails}
            list={list}
            parent={parent}
          />
        </span>
      )}
      <span role="gridcell" className="task-row__actions">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Actions for ${task.title}`}
          onClick={(event) => {
            event.stopPropagation();
            onMenu(task.id, event);
          }}
        >
          <Ellipsis className="size-icon-md" aria-hidden="true" />
        </button>
      </span>
    </div>
  );
});
