import type { Command, CommandRegistry } from "../../../app/commands/command.types";
import type { RunCommand } from "../../../app/workspace/workspace.types";
import type { TaskActions } from "./taskActions";
import type { TaskIndex } from "./taskIndex";
import { TASK_PRIORITIES } from "./taskFilter";
import { hasManualOrder } from "./taskViewState";
import type { TaskGrouping, TaskSort } from "./taskSort";
import type { TaskViewId } from "./taskViews";
import type { TaskPriority } from "../task.types";
import { TASK_TITLE_LIMIT } from "./taskValidation";

const TITLE_MESSAGE = "A title has up to 500 characters.";

function resolveTitle(text: string) {
  return text.length <= TASK_TITLE_LIMIT
    ? { ok: true as const, value: text, description: `New task “${text}”` }
    : { ok: false as const, message: TITLE_MESSAGE };
}

interface TaskEditCommandsOptions {
  index: TaskIndex;
  view: TaskViewId;
  sort: TaskSort;
  grouping: TaskGrouping;
  cursor: string | null;
  targets: readonly string[];
  topTargets: readonly string[];
  visible: readonly string[];
  canUndo: boolean;
  actions: TaskActions;
  run: RunCommand;
  after: () => void;
  onAdd: (title?: string) => void;
  onAddSubtask: (parentId: string) => void;
  onCapture: (title: string) => void;
  onEditTitle: (id: string) => void;
  onOpen: () => void;
  onToggle: (ids: readonly string[]) => void;
  onDelete: (ids: readonly string[]) => void;
}

export function createTaskEditCommands(options: TaskEditCommandsOptions): CommandRegistry {
  const { index, view, sort, cursor, targets, topTargets, visible, actions, run, after } = options;
  const current = index.data.tasks.get(cursor ?? "");
  const some = {
    enabled: targets.length > 0,
    unavailable: "Select a task first.",
    contextual: true,
  };
  const top = {
    enabled: topTargets.length > 0,
    unavailable: targets.length > 0 ? "A subtask only has a title and notes." : some.unavailable,
    contextual: true,
  };
  const single = { ...some, enabled: current !== undefined };
  const order = {
    enabled:
      targets.length > 0 &&
      (hasManualOrder(view, sort, options.grouping) ||
        (view !== "completed" && !!current?.parentId)),
    unavailable: "Choose Manual order to move tasks.",
  };
  const then = (action: () => void) => () => {
    action();
    after();
  };
  const priorities = Object.fromEntries(
    TASK_PRIORITIES.map((name, priority): [string, Command] => [
      `task.priority.${name}`,
      {
        ...top,
        execute: then(() =>
          actions.edit(topTargets, { priority: priority as TaskPriority }, "Priority"),
        ),
      },
    ]),
  );

  return {
    ...priorities,
    "task.create": { resolve: resolveTitle, execute: (_, title) => options.onAdd(title) },
    "task.capture": {
      resolve: resolveTitle,
      execute: (_, title) => (title === undefined ? run("task.capture") : options.onCapture(title)),
    },
    "task.createSubtask": {
      ...single,
      enabled: current !== undefined && !current.completedAt,
      execute: () => current && options.onAddSubtask(current.parentId ?? current.id),
    },
    "task.open": { ...single, execute: options.onOpen },
    "task.edit": { ...single, execute: () => cursor && options.onEditTitle(cursor) },
    "task.toggle": { ...some, execute: then(() => options.onToggle(targets)) },
    "task.delete": { ...some, execute: then(() => options.onDelete(targets)) },
    "task.duplicate": { ...some, execute: then(() => actions.duplicate(targets)) },
    "task.someday": { ...top, execute: then(() => actions.someday(topTargets)) },
    "task.convert": {
      ...single,
      enabled: Boolean(current?.parentId),
      unavailable: "Select a subtask first.",
      execute: () => current && actions.convert(current.id),
    },
    "task.moveUp": { ...order, execute: () => actions.shift(targets, visible, -1) },
    "task.moveDown": { ...order, execute: () => actions.shift(targets, visible, 1) },
    "task.undo": {
      enabled: options.canUndo,
      unavailable: "There is nothing to undo.",
      execute: () => actions.undo(),
    },
  };
}
