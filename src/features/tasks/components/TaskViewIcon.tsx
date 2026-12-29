import { Hash } from "lucide-react";

import type { TaskIndex } from "../utils/taskIndex";
import { getViewListId, isBuiltInTaskView } from "../utils/taskViews";
import type { TaskViewId } from "../utils/taskViews";
import { TaskListIcon } from "./TaskListIcon";
import { TASK_VIEW_ICONS } from "./taskViewIcons";
import "./TaskViewIcon.css";

interface TaskViewIconProps {
  view: TaskViewId;
  index: TaskIndex;
  className: string;
}

export function TaskViewIcon({ view, index, className }: TaskViewIconProps) {
  const list = index.data.lists.get(getViewListId(view) ?? "");
  if (list) return <TaskListIcon list={list} className={className} />;

  const Icon = isBuiltInTaskView(view) ? TASK_VIEW_ICONS[view] : Hash;

  return (
    <Icon
      className={`task-view-icon ${className}`}
      data-view={isBuiltInTaskView(view) ? view : "tag"}
      aria-hidden="true"
    />
  );
}
