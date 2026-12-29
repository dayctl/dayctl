import { useState } from "react";
import type { MouseEvent } from "react";

import { useStableCallback } from "../../../../shared/useStableCallback";
import type { TasksController } from "../../hooks/useTasksController";
import type { TaskMenuState } from "./TaskListMenu";
import type { TaskRowHandlers } from "./TaskListRow";

export function useTaskRowHandlers(
  tasks: TasksController,
  openMenu: (menu: TaskMenuState) => void,
): TaskRowHandlers {
  const { selection, inspector, view, actions } = tasks;
  const onSelect = useStableCallback((id: string, event: MouseEvent) => {
    if (event.metaKey || (event.ctrlKey && event.button === 0)) selection.toggle(id);
    else selection.place(id, event.shiftKey);
  });
  const onMenu = useStableCallback((id: string, event: MouseEvent) => {
    event.preventDefault();
    if (!selection.targets.includes(id)) selection.place(id, false);
    openMenu({
      position: { x: event.clientX, y: event.clientY },
      origin: event.currentTarget.closest<HTMLElement>("[data-task-id]") as HTMLElement,
    });
  });
  const onOpen = useStableCallback(() => inspector.show());
  const onExpand = useStableCallback(view.setExpandedTask);
  const onRename = useStableCallback((id: string, title: string) =>
    actions.edit([id], { title }, "Rename"),
  );
  const onEndEditing = useStableCallback(() => tasks.setEditing(null));
  const [handlers] = useState(() => ({
    onSelect,
    onMenu,
    onOpen,
    onExpand,
    onRename,
    onEndEditing,
    onToggle: tasks.toggle,
  }));

  return handlers;
}
