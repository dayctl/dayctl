import {
  ArrowDownUp,
  Columns2,
  ListFilter,
  PanelRight,
  Plus,
  Search,
  Settings,
} from "lucide-react";

import { AppToolbar } from "../../../app/layouts/AppToolbar";
import { TASK_LAYOUT_LABELS, TASK_LAYOUTS } from "../../../app/preferences/taskPreferences";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { useKeymap } from "../../../app/keyboard/useKeymap";
import type { WorkspaceShell } from "../../../app/workspace/useWorkspaceShell";
import { DropdownMenu, IconButton } from "../../../design-system/components";
import type { TasksController } from "../hooks/useTasksController";
import { getGroupingLabel, TASK_GROUPINGS, getSortLabel, TASK_SORTS } from "../utils/taskSort";
import { getTaskViewLabel } from "../utils/taskViews";
import { canSortView } from "../utils/taskViewState";
import { getViewOptions } from "../utils/taskViewCommands";
import type { TaskViewId } from "../utils/taskViews";

interface TaskToolbarProps {
  tasks: TasksController;
  shell: WorkspaceShell;
  searchDisabled: boolean;
}

export function TaskToolbar({ tasks, shell, searchDisabled }: TaskToolbarProps) {
  const { index, view, selection, inspector } = tasks;
  const { compact, sidebar, run } = shell;
  const { hint } = useKeymap();
  const { preferences, update } = usePreferences();
  const { taskLayout } = preferences;
  const title = (label: string, command: string) => {
    const keys = hint(command);
    return keys ? `${label} (${keys})` : label;
  };
  const label = getTaskViewLabel(index, view.view);
  const selected = selection.active ? selection.targets.length : 0;

  return (
    <AppToolbar
      sidebarCollapsed={sidebar.layout.collapsed}
      sidebarToggleDisabled={false}
      onToggleSidebar={() => sidebar.toggle()}
      heading={
        <div className="flex min-w-0 items-baseline gap-2">
          {compact && (
            <DropdownMenu
              label={label}
              triggerClassName="bg-transparent text-lg font-semibold"
              items={getViewOptions(index, view.view).map((option) => ({
                id: option.value,
                label: option.label,
                selected: option.selected,
                onSelect: () => tasks.open(option.value as TaskViewId),
              }))}
            />
          )}
          <span className="shrink-0 text-sm tabular-nums text-secondary" role="status">
            {selected > 0 ? `${selected} selected` : ""}
          </span>
        </div>
      }
      compactActions={
        <>
          <IconButton
            icon={Plus}
            size="touch"
            aria-label="New task"
            onClick={() => run("task.create")}
          />
          <IconButton
            icon={Search}
            size="touch"
            aria-label="Search"
            disabled={searchDisabled}
            onClick={() => run("search.open")}
          />
          <IconButton
            icon={Settings}
            size="touch"
            aria-label="Settings"
            onClick={() => run("settings.open")}
          />
        </>
      }
    >
      {!compact && (
        <>
          {canSortView(view.view) && (
            <DropdownMenu
              icon={ArrowDownUp}
              triggerAriaLabel="Sort and group"
              items={[
                ...TASK_SORTS.map((sort) => ({
                  id: `sort-${sort}`,
                  label: `Sort: ${getSortLabel(sort, view.view)}`,
                  selected: view.sort === sort,
                  onSelect: () => view.setSort(sort),
                })),
                ...TASK_GROUPINGS.map((grouping) => ({
                  id: `group-${grouping}`,
                  label: `Group: ${getGroupingLabel(grouping, view.view)}`,
                  selected: view.grouping === grouping,
                  onSelect: () => view.setGrouping(grouping),
                })),
              ]}
            />
          )}
          <IconButton
            icon={ListFilter}
            size="compact"
            aria-label="Filter"
            aria-pressed={view.filter !== null}
            title={title("Filter", "tasks.filter")}
            className="aria-pressed:bg-accent-subtle"
            onClick={() => (view.filter === null ? run("tasks.filter") : view.setFilter(null))}
          />
          <DropdownMenu
            icon={Columns2}
            triggerAriaLabel={`Layout: ${TASK_LAYOUT_LABELS[taskLayout]}`}
            items={TASK_LAYOUTS.map((layout) => ({
              label: TASK_LAYOUT_LABELS[layout],
              selected: taskLayout === layout,
              onSelect: () => update({ taskLayout: layout }),
            }))}
          />
          <IconButton
            icon={PanelRight}
            size="compact"
            aria-label="Task details"
            aria-pressed={inspector.open}
            title={title("Task details", "tasks.inspector")}
            className="aria-pressed:bg-accent-subtle"
            onClick={() => run("tasks.inspector")}
          />
          <IconButton
            icon={Search}
            size="compact"
            aria-label="Search"
            title={title("Search", "search.open")}
            disabled={searchDisabled}
            onClick={() => run("search.open")}
          />
          <IconButton
            icon={Plus}
            size="compact"
            aria-label="New task"
            title={title("New task", "task.create")}
            onClick={() => run("task.create")}
          />
        </>
      )}
    </AppToolbar>
  );
}
