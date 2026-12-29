import { CheckRing } from "../../../design-system/components";
import type { Task } from "../task.types";
import { TASK_PRIORITY_LABELS } from "../utils/taskFilter";

interface TaskCheckboxProps {
  task: Task;
  onToggle: (ids: readonly string[]) => void;
  tabIndex?: number;
}

export function TaskCheckbox({ task, onToggle, tabIndex }: TaskCheckboxProps) {
  const priority = task.priority ? `, ${TASK_PRIORITY_LABELS[task.priority]} priority` : "";

  return (
    <CheckRing
      level={task.priority}
      aria-label={`${task.completedAt ? "Reopen" : "Complete"} ${task.title}${priority}`}
      checked={task.completedAt !== null}
      tabIndex={tabIndex}
      onToggle={() => onToggle([task.id])}
    />
  );
}
