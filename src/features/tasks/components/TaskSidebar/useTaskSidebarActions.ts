import { useRef, useState } from "react";

import { useRegionHandler } from "../../../../app/keyboard/regions";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { DEFAULT_TASK_LIST } from "../../../../app/preferences/taskPreferences";
import { useSortable } from "../../../../shared/interactions/useSortable";
import { useStableCallback } from "../../../../shared/useStableCallback";
import type { TaskStore } from "../../store/taskStore";
import type { TaskListDialogState } from "../../taskDialogs.types";
import type { TaskIndex } from "../../utils/taskIndex";
import { getTaskLists, moveTaskList } from "../../utils/taskLists";
import { getViewTag } from "../../utils/taskViews";
import type { TaskViewId } from "../../utils/taskViews";

interface TaskSidebarActionsOptions {
  index: TaskIndex;
  store: TaskStore;
  onDialog: (dialog: TaskListDialogState) => void;
}

export function useTaskSidebarActions({ index, store, onDialog }: TaskSidebarActionsOptions) {
  const [announcement, setAnnouncement] = useState("");
  const { preferences, update } = usePreferences();
  const rootRef = useRef<HTMLDivElement>(null);
  const listsRef = useRef<HTMLDivElement>(null);
  const lists = getTaskLists(index.data.lists);

  function moveList(id: string, position: number) {
    const list = index.data.lists.get(id);
    if (!list || position < 0 || position >= lists.length) return;

    moveTaskList(store, id, position);
    setAnnouncement(`${list.name} moved to position ${position + 1} of ${lists.length}`);
  }

  useSortable(listsRef, moveList);

  const stepList = useStableCallback((id: string, step: number) =>
    moveList(id, lists.findIndex((list) => list.id === id) + step),
  );
  const getListMenu = useStableCallback((id: string) => {
    const list = index.data.lists.get(id);
    if (!list) return [];

    return [
      {
        label: "Use for new tasks",
        selected: preferences.taskList === id,
        onSelect: () => update({ taskList: preferences.taskList === id ? DEFAULT_TASK_LIST : id }),
      },
      { label: "Edit list", onSelect: () => onDialog({ mode: "edit", list }) },
      {
        label: "Delete list",
        destructive: true,
        onSelect: () => onDialog({ mode: "delete", list }),
      },
    ];
  });
  const getTagMenu = useStableCallback((tag: string) => [
    { label: "Rename tag", onSelect: () => onDialog({ mode: "renameTag", tag }) },
    {
      label: "Remove tag",
      destructive: true,
      onSelect: () => onDialog({ mode: "removeTag", tag }),
    },
  ]);

  const openMenuDialog = (item: HTMLElement, mode: "edit" | "delete") => {
    const list = index.data.lists.get(item.dataset.regionItem ?? "");
    if (list) onDialog({ mode, list });
  };

  useRegionHandler(rootRef, (command, item) => {
    const id = item.dataset.regionItem ?? "";
    const tag = getViewTag(item.dataset.view as TaskViewId);

    switch (command) {
      case "task.create":
        if (!index.data.lists.has(id)) return false;
        onDialog({ mode: "create" });
        return true;
      case "task.edit":
        if (tag) onDialog({ mode: "renameTag", tag });
        else openMenuDialog(item, "edit");
        return true;
      case "task.delete":
        if (tag) onDialog({ mode: "removeTag", tag });
        else openMenuDialog(item, "delete");
        return true;
      case "task.moveUp":
      case "task.moveDown":
        if (index.data.lists.has(id)) stepList(id, command === "task.moveUp" ? -1 : 1);
        return true;
      default:
        return false;
    }
  });

  return { rootRef, listsRef, lists, announcement, stepList, getListMenu, getTagMenu };
}
