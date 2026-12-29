import { X } from "lucide-react";
import { useRef } from "react";
import type { RefObject } from "react";

import { activateRegionItem, useRegionHandler } from "../../../../app/keyboard/regions";
import { Dialog, IconButton, ResizeHandle } from "../../../../design-system/components";
import { INSPECTOR_WIDTH } from "../../hooks/useTaskInspector";
import type { TasksController } from "../../hooks/useTasksController";
import { TaskInspectorContent } from "./TaskInspectorContent";

interface TaskInspectorProps {
  tasks: TasksController;
  paneRef: RefObject<HTMLDivElement | null>;
}

export function TaskInspector({ tasks, paneRef }: TaskInspectorProps) {
  const { inspector, visible } = tasks;
  const panel = useRef<HTMLElement>(null);

  useRegionHandler(
    panel,
    (command, item) => {
      if (command !== "task.open") return false;
      activateRegionItem(item);
      return true;
    },
    inspector.open && inspector.wide && visible,
  );

  if (!inspector.open || !visible) return null;
  if (!inspector.wide) {
    return (
      <Dialog title="Task details" description="" open onOpenChange={inspector.setOpen}>
        <TaskInspectorContent tasks={tasks} />
      </Dialog>
    );
  }

  return (
    <aside
      ref={panel}
      id="task-inspector"
      data-region-handler
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        const target = event.target as HTMLElement;
        const row = target.closest<HTMLElement>("[data-region-item]");
        if (!row || row === target || !event.currentTarget.contains(target)) return;
        event.preventDefault();
        event.stopPropagation();
        row.focus();
      }}
      className="task-inspector"
      data-keyboard-region="inspector"
      data-region="details"
      aria-label="Task details"
    >
      <ResizeHandle
        className="task-inspector__resize"
        label="Resize task details"
        controls="task-inspector"
        shellRef={paneRef}
        width={inspector.width}
        limits={INSPECTOR_WIDTH}
        property="--inspector-width"
        edge="start"
        onResize={inspector.setWidth}
      />
      <IconButton
        icon={X}
        size="compact"
        className="task-inspector__close"
        aria-label="Close task details"
        onClick={() => inspector.setOpen(false)}
      />
      <TaskInspectorContent tasks={tasks} />
    </aside>
  );
}
