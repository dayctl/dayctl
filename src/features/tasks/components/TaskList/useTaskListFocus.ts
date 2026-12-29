import { useEffect } from "react";
import type { RefObject } from "react";

import type { TasksController } from "../../hooks/useTasksController";

const HIDDEN_PANE = '.workspace-pane[data-active="false"]';

export function useTaskListFocus(
  container: RefObject<HTMLElement | null>,
  { visible, visits, editing, selection: { cursor }, view: { view } }: TasksController,
) {
  useEffect(() => {
    const list = container.current;
    if (!visible || editing || !list) return;

    const active = document.activeElement;
    const free =
      !active ||
      active === document.body ||
      active.id === "main-content" ||
      active.closest(HIDDEN_PANE);
    if (!free && active !== list && !active.closest(".task-row")) return;

    const row = cursor ? list.querySelector<HTMLElement>(`#task-${cursor}`) : null;
    row?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: "nearest" });
  }, [container, visible, visits, editing, cursor, view]);
}
