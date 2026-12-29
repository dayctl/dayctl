import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { WorkspaceShell } from "../../../app/workspace/useWorkspaceShell";
import { useStableCallback } from "../../../shared/useStableCallback";
import type { TaskStore } from "../store/taskStore";
import { createTaskActions } from "../utils/taskActions";
import { getViewDefaults } from "../utils/taskDefaults";
import { getTokenDraft, getTokenPlace, readTokens, uniqueTags } from "../utils/taskTokens";
import type { TaskTokenValue } from "../utils/taskTokens";
import { TASK_VIEWS, taskMatchesView } from "../utils/taskViews";
import type { TaskViewId } from "../utils/taskViews";
import { getKnownView } from "../utils/taskViewState";
import type { TaskListDialogState } from "../taskDialogs.types";
import { useCompletedTasks } from "./useCompletedTasks";
import { useTaskDates } from "./useTaskDates";
import { useTaskIndex } from "./useTaskIndex";
import { useTaskInspector } from "./useTaskInspector";
import { useTaskPlan } from "./useTaskPlan";
import { useTaskNotice } from "./useTaskNotice";
import { useTaskRows } from "./useTaskRows";
import { useTaskSelection } from "./useTaskSelection";
import { useTaskView } from "./useTaskView";

export interface NewTask {
  kind: "new";
  parentId: string | null;
  after: string | null;
}

type TaskEditing = { kind: "title"; id: string } | NewTask;

export function useTasksController(store: TaskStore, shell: WorkspaceShell) {
  const { preferences } = usePreferences();
  const { snapshot, index, getIndex } = useTaskIndex(store);
  const stored = useTaskView(preferences);
  const view = {
    ...stored,
    view: snapshot.status === "ready" ? getKnownView(index, stored.view) : stored.view,
  };
  const { groups, ids } = useTaskRows(index, view, snapshot.completed);
  const selection = useTaskSelection(ids);
  const inspector = useTaskInspector(preferences.taskLayout);
  const notice = useTaskNotice();
  const [editing, setEditing] = useState<TaskEditing | null>(null);
  const [deleting, setDeleting] = useState<readonly string[] | null>(null);
  const [listDialog, setListDialog] = useState<TaskListDialogState | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const [actions] = useState(() => createTaskActions({ store, getIndex, onNotice: notice.show }));
  const visible = shell.active === "tasks";
  const [shown, setShown] = useState({ visible, visits: 0 });
  if (shown.visible !== visible) setShown({ visible, visits: shown.visits + 1 });
  const planning = useTaskPlan(index, shell);

  useCompletedTasks(store, snapshot, view, visible);

  const open = useStableCallback((next?: TaskViewId) => {
    shell.openWorkspace("tasks");
    if (!next || next === view.view) return;
    view.show(next);
    selection.reset();
    setEditing(null);
  });

  function add({ text, tokens }: TaskTokenValue, draft: NewTask) {
    const { taskList, taskBlockDuration } = preferences;
    const defaults = draft.parentId
      ? {}
      : getViewDefaults(
          view.view,
          index,
          draft.after,
          index.data.lists.has(taskList) ? taskList : null,
        );
    const chosen = getTokenDraft(tokens);
    const tags = [...(defaults.tags ?? []), ...(chosen.tags ?? [])];
    const id = actions.create(
      {
        ...defaults,
        ...chosen,
        ...(tags.length > 0 && { tags: uniqueTags(tags) }),
        parentId: draft.parentId,
        title: text,
      },
      draft.after,
      getTokenPlace(tokens, taskBlockDuration),
    );
    const created = getIndex().data.tasks.get(id ?? "");

    if (!id || !created) return null;
    if (
      !draft.parentId &&
      !taskMatchesView(view.view, created, getIndex().blocks.get(created.id), index.today)
    ) {
      const list = index.data.lists.get(created.listId ?? "");
      notice.show({ title: `Added to ${list?.name ?? "Inbox"}` });
    }
    selection.place(id, false);

    return id;
  }

  function reveal(id: string) {
    const task = index.data.tasks.get(id);
    const top = index.data.tasks.get(task?.parentId ?? "") ?? task;
    if (!task || !top) return;

    const holds = (candidate: TaskViewId) =>
      taskMatchesView(candidate, top, index.blocks.get(top.id), index.today);
    const place = [view.view, ...TASK_VIEWS].find(holds);

    open(top.completedAt ? "completed" : (place ?? "anytime"));
    if (task.parentId) view.setExpandedTask(top.id, true);
    selection.place(id, false);
    inspector.setOpen(true);
  }

  function toggle(targets: readonly string[]) {
    view.keep(
      targets.flatMap((id) => {
        const task = index.data.tasks.get(id);
        return task ? [{ task, blocks: index.blocks.get(id) }] : [];
      }),
    );
    if (!visible && targets.some((id) => !index.data.tasks.get(id)?.completedAt)) {
      notice.show({ title: "Task completed", undo: true });
    }
    actions.toggle(targets);
  }

  const dates = useTaskDates(index.today);

  return {
    dates,
    read: (text: string) => readTokens(text, index, dates),
    run: shell.run,
    store,
    snapshot,
    index,
    view,
    groups,
    ids,
    selection,
    inspector,
    notice,
    editing,
    setEditing,
    deleting,
    setDeleting,
    listDialog,
    setListDialog,
    filterRef,
    actions,
    visible,
    visits: shown.visits,
    ...planning,
    open,
    reveal: useStableCallback(reveal),
    add,
    toggle: useStableCallback(toggle),
    startAdding: (parentId: string | null = null) => {
      open();
      if (parentId) view.setExpandedTask(parentId, true);
      flushSync(() => setEditing({ kind: "new", parentId, after: selection.cursor }));
    },
    requestDelete: (targets: readonly string[]) => {
      if (targets.length > 1 || targets.some((id) => index.children.has(id))) setDeleting(targets);
      else actions.remove(targets);
    },
  };
}

export type TasksController = ReturnType<typeof useTasksController>;
