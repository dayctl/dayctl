import { ListFilter, X } from "lucide-react";

import { focusMain } from "../../../app/keyboard/regions";
import { IconButton } from "../../../design-system/components";
import type { TasksController } from "../hooks/useTasksController";
import { getDateFilters, isFiltering } from "../utils/taskFilter";
import { TaskTokenField } from "./TaskTokenField";
import "./TaskFilterBar.css";

export function TaskFilterBar({ tasks }: { tasks: TasksController }) {
  const { view, index, filterRef } = tasks;
  if (!view.filter) return null;

  const close = () => {
    view.setFilter(null);
    focusMain();
  };

  return (
    <div className="task-filter" role="search" aria-label="Filter tasks">
      <ListFilter className="size-icon-sm shrink-0" aria-hidden="true" />
      <TaskTokenField
        ref={filterRef}
        aria-label="Filter tasks"
        placeholder="Text, @list, #tag, !priority or ^date"
        index={index}
        dates={getDateFilters}
        create={false}
        value={view.filter}
        onValueChange={view.setFilter}
        onConfirm={(value) => {
          view.setFilter(isFiltering(value) ? value : null);
          focusMain();
        }}
        onCancel={close}
      />
      <IconButton icon={X} size="compact" aria-label="Clear filter" onClick={close} />
    </div>
  );
}
