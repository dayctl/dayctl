import { useEffect, useRef } from "react";

import { useAutosavedText } from "../../../../shared/useAutosavedText";
import type { Task } from "../../task.types";
import { TASK_TITLE_LIMIT } from "../../utils/taskValidation";

interface TaskInspectorTitleProps {
  task: Task;
  focusRequest: number;
  takeFocusRequest: () => boolean;
  onSave: (title: string) => void;
  onLeave: () => void;
}

export function TaskInspectorTitle({
  task,
  focusRequest,
  takeFocusRequest,
  onSave,
  onLeave,
}: TaskInspectorTitleProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const title = useAutosavedText(task.title, (text) => {
    const next = text.replace(/\s+/g, " ").trim();
    if (next && next !== task.title) onSave(next);
  });

  useEffect(() => {
    if (focusRequest > 0 && takeFocusRequest()) field.current?.focus();
  }, [focusRequest, takeFocusRequest]);

  return (
    <textarea
      ref={field}
      rows={1}
      className="task-inspector__title"
      aria-label="Task title"
      data-completed={task.completedAt !== null || undefined}
      maxLength={TASK_TITLE_LIMIT}
      value={title.text}
      onChange={(event) => title.change(event.target.value)}
      onBlur={() => title.commit()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") title.discard();
        else title.commit();
        onLeave();
      }}
    />
  );
}
