import type { CommandOption, CommandRegistry } from "../../../app/commands/command.types";
import type { TaskViewController } from "../hooks/useTaskView";
import type { TaskSelectionController } from "../hooks/useTaskSelection";
import { byPosition } from "./taskGroups";
import type { TaskIndex } from "./taskIndex";
import { TASK_LAYOUT_LABELS, TASK_LAYOUTS } from "../../../app/preferences/taskPreferences";
import type { TaskLayout } from "../../../app/preferences/taskPreferences";
import type { RunCommand } from "../../../app/workspace/workspace.types";
import { getGroupingLabel, TASK_GROUPINGS, TASK_SORT_LABELS, TASK_SORTS } from "./taskSort";
import { countTasks, TASK_VIEW_LABELS, TASK_VIEWS } from "./taskViews";
import type { TaskViewId } from "./taskViews";
import { canSortView } from "./taskViewState";

export function getViewOptions(index: TaskIndex, current: TaskViewId): CommandOption[] {
  const lists = [...index.data.lists.values()].sort(byPosition);

  return [
    ...TASK_VIEWS.map((view) => ({ value: view, label: TASK_VIEW_LABELS[view], group: "Views" })),
    ...lists.map(({ id, name, color }) => ({
      value: `list:${id}`,
      label: name,
      input: name,
      color,
      group: "Lists",
    })),
    ...countTasks(index).tags.map(({ tag }) => ({
      value: `tag:${tag}`,
      label: `#${tag}`,
      input: `#${tag}`,
      group: "Tags",
    })),
  ].map((option) => ({ ...option, selected: option.value === current }));
}

interface TaskViewCommandsOptions {
  index: TaskIndex;
  view: TaskViewController;
  selection: TaskSelectionController;
  open: (view?: TaskViewId) => void;
  setExpanded: (open: boolean) => void;
  focusFilter: () => void;
  layout: TaskLayout;
  setLayout: (layout: TaskLayout) => void;
  searchTags: () => void;
  run: RunCommand;
}

export function createTaskViewCommands({
  index,
  view,
  selection,
  open,
  setExpanded,
  focusFilter,
  layout,
  setLayout,
  searchTags,
  run,
}: TaskViewCommandsOptions): CommandRegistry {
  const options = () => getViewOptions(index, view.view);

  function stepView(step: number) {
    const views = options().map(({ value }) => value as TaskViewId);
    const at = views.indexOf(view.view);

    open(views[(((at + step) % views.length) + views.length) % views.length]);
  }

  return {
    "tasks.open": { options, execute: (_, target) => open(target as TaskViewId | undefined) },
    ...Object.fromEntries(
      TASK_VIEWS.map((id) => [
        `tasks.view.${id}`,
        { selected: view.view === id, execute: () => open(id) },
      ]),
    ),
    "tasks.nextView": { execute: (count = 1) => stepView(count) },
    "tasks.previousView": { execute: (count = 1) => stepView(-count) },
    "tasks.next": { execute: (count = 1) => selection.step(count) },
    "tasks.previous": { execute: (count = 1) => selection.step(-count) },
    "tasks.extendNext": { execute: () => selection.step(1, true) },
    "tasks.extendPrevious": { execute: () => selection.step(-1, true) },
    "tasks.first": { execute: () => selection.step(-Infinity) },
    "tasks.last": { execute: () => selection.step(Infinity) },
    "tasks.visual": { execute: selection.toggleVisual },
    "tasks.selectAll": { execute: selection.pickAll },
    "tasks.expand": { execute: () => setExpanded(true) },
    "tasks.collapse": { execute: () => setExpanded(false) },
    "tasks.filter": { execute: focusFilter },
    "tasks.sort": {
      enabled: canSortView(view.view),
      unavailable: "This view has its own order.",
      options: () =>
        TASK_SORTS.map((sort) => ({
          value: sort,
          label: TASK_SORT_LABELS[sort],
          selected: view.sort === sort,
        })),
      execute: (_, sort) => {
        if (sort === undefined) return run("tasks.sort");
        const known = TASK_SORTS.find((entry) => entry === sort);
        if (known) view.setSort(known);
      },
    },
    "tasks.group": {
      enabled: canSortView(view.view),
      unavailable: "This view has its own order.",
      options: () =>
        TASK_GROUPINGS.map((grouping) => ({
          value: grouping,
          label: getGroupingLabel(grouping, view.view),
          selected: view.grouping === grouping,
        })),
      execute: (_, grouping) => {
        if (grouping === undefined) return run("tasks.group");
        const known = TASK_GROUPINGS.find((entry) => entry === grouping);
        if (known) view.setGrouping(known);
      },
    },
    "tasks.layout": {
      options: () =>
        TASK_LAYOUTS.map((value) => ({
          value,
          label: TASK_LAYOUT_LABELS[value],
          selected: layout === value,
        })),
      execute: (_, value) => {
        if (value === undefined) return run("tasks.layout");
        const known = TASK_LAYOUTS.find((entry) => entry === value);
        if (known) setLayout(known);
      },
    },
    "tasks.searchTags": { execute: searchTags },
  };
}
