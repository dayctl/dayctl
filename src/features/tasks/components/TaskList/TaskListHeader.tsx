import { memo, useMemo } from "react";

import type { TaskGroup } from "../../utils/taskGroups";
import type { TaskIndex } from "../../utils/taskIndex";
import { formatLongDay } from "../../utils/taskDates";
import { describeTaskCount, getTaskSummary } from "../../utils/taskSummary";
import { getTaskViewLabel } from "../../utils/taskViews";
import type { TaskViewId } from "../../utils/taskViews";
import { TaskViewIcon } from "../TaskViewIcon";
import "./TaskListHeader.css";

interface TaskListHeaderProps {
  view: TaskViewId;
  groups: readonly TaskGroup[];
  index: TaskIndex;
}

export const TaskListHeader = memo(function TaskListHeader({
  view,
  groups,
  index,
}: TaskListHeaderProps) {
  const summary = useMemo(() => getTaskSummary(view, groups, index), [view, groups, index]);
  const { done, total, overdue, scheduled } = summary;

  return (
    <header className="task-header">
      <TaskViewIcon view={view} index={index} className="task-header__icon" />
      <h1 className="task-header__title">{getTaskViewLabel(index, view)}</h1>
      {view === "today" && <span className="task-header__date">{formatLongDay(index.today)}</span>}
      {total > 0 && (
        <p className="task-header__summary">
          {overdue > 0 && <span data-tone="danger">{overdue} overdue</span>}
          {scheduled && <span>{scheduled} scheduled</span>}
          {view !== "completed" && <span>{describeTaskCount(summary)}</span>}
          {done > 0 && (
            <progress
              className="task-header__progress"
              value={done}
              max={total}
              aria-hidden="true"
            />
          )}
        </p>
      )}
    </header>
  );
});
