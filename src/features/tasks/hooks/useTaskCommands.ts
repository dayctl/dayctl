import { flushSync } from "react-dom";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { useWeekStart } from "../../../app/preferences/useWeekStart";
import type { WorkspaceShell } from "../../../app/workspace/useWorkspaceShell";
import type { WorkspaceKeyboard } from "../../../app/workspace/workspace.types";
import type { CommandRegistry } from "../../../app/commands/command.types";
import { focusRegion, focusSidebar } from "../../../app/keyboard/regions";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { createTaskArgumentCommands } from "../utils/taskArgumentCommands";
import { createTaskEditCommands } from "../utils/taskEditCommands";
import { createTaskList } from "../utils/taskLists";
import { EMPTY_TOKEN_VALUE } from "../utils/taskTokens";
import { createTaskViewCommands } from "../utils/taskViewCommands";
import type { TasksController } from "./useTasksController";

export function useTaskCommands(tasks: TasksController, shell: WorkspaceShell): WorkspaceKeyboard {
  const { preferences, update } = usePreferences();
  const weekStart = useWeekStart();
  const { index, view, selection, inspector, actions } = tasks;
  const { commandLine, sidebar, run } = shell;
  const { targets, cursor } = selection;
  const topTargets = targets.filter((id) => !index.data.tasks.get(id)?.parentId);
  const editing = tasks.editing !== null || tasks.deleting !== null || tasks.listDialog !== null;
  const panelOpen = sidebar.panel !== "workspace" && (shell.compact || !sidebar.layout.collapsed);

  function setExpanded(open: boolean) {
    const task = index.data.tasks.get(cursor ?? "");
    if (!task) {
      if (!open) focusSidebar();
      return;
    }

    if (task.parentId && !open) selection.place(task.parentId, false);
    else if (index.children.has(task.id) && view.expanded.has(task.id) !== open) {
      view.setExpandedTask(task.id, open);
    } else if (open) focusRegion("details");
    else focusSidebar();
  }

  function escape() {
    if (commandLine.open) commandLine.close();
    else if (selection.visual) selection.clear();
    else if (panelOpen) sidebar.closePanel();
    else if (inspector.open) inspector.setOpen(false);
    else if (selection.active) selection.clear();
    else if (view.filter !== null) view.setFilter(null);
    else tasks.notice.dismiss();
  }

  function focusFilter() {
    if (view.filter === null) flushSync(() => view.setFilter(EMPTY_TOKEN_VALUE));
    tasks.filterRef.current?.select();
  }

  const commands: CommandRegistry = {
    ...createTaskViewCommands({
      index,
      view,
      selection,
      open: tasks.open,
      setExpanded,
      focusFilter,
      layout: preferences.taskLayout,
      setLayout: (taskLayout) => update({ taskLayout }),
      searchTags: () =>
        shell.setSearchRequest({ mode: "palette", command: "tasks.open", query: "#" }),
      run,
    }),
    ...createTaskArgumentCommands({
      index,
      targets: topTargets,
      availability: {
        enabled: topTargets.length > 0,
        contextual: true,
        unavailable:
          targets.length > 0 ? "A subtask only has a title and notes." : "Select a task first.",
      },
      actions,
      dates: {
        today: calendarDateToLocalDate(index.today),
        format: preferences.dateFormat,
        timeFormat: preferences.timeFormat,
        weekStart,
        locale: navigator.language,
      },
      blockDuration: preferences.taskBlockDuration,
      run,
      onPlan: tasks.startPlan,
      after: selection.endVisual,
    }),
    ...createTaskEditCommands({
      index,
      view: view.view,
      sort: view.sort,
      grouping: view.grouping,
      cursor,
      targets,
      topTargets,
      visible: tasks.ids,
      canUndo: tasks.snapshot.undo.length > 0,
      actions,
      run,
      after: selection.endVisual,
      onAdd: (title) => {
        if (title === undefined) return tasks.startAdding();
        tasks.add(tasks.read(title), { kind: "new", parentId: null, after: cursor });
      },
      onAddSubtask: tasks.startAdding,
      onCapture: (title) => {
        if (actions.create({ title })) tasks.notice.show({ title: "Added to Inbox" });
      },
      onEditTitle: (id) => flushSync(() => tasks.setEditing({ kind: "title", id })),
      onOpen: inspector.show,
      onToggle: tasks.toggle,
      onDelete: tasks.requestDelete,
    }),
    "tasks.region.details": {
      enabled: cursor !== null,
      unavailable: "Select a task first.",
      execute: () => {
        flushSync(() => inspector.setOpen(true));
        focusRegion("details");
      },
    },
    "tasks.inspector": {
      selected: inspector.open,
      execute: () => inspector.setOpen(!inspector.open),
    },
    "tasks.newList": {
      resolve: (text) => ({ ok: true, value: text, description: `New list “${text}”` }),
      execute: (_, name) => {
        if (name === undefined) return tasks.setListDialog({ mode: "create" });
        const problem = createTaskList(tasks.store, { name });
        if (problem) tasks.notice.show({ title: problem });
      },
    },
    "event.escape": { execute: escape },
  };

  return {
    commands,
    context: "tasks",
    mode: commandLine.open ? "command" : selection.visual ? "visual" : "normal",
    enabled: !editing && tasks.snapshot.status === "ready",
    busy: editing,
    panelsLocked: false,
    searchUnavailable: editing,
  };
}
