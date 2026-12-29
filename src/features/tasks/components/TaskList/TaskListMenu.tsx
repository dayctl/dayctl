import {
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Circle,
  CircleCheck,
  CopyPlus,
  Flag,
  FolderInput,
  Hash,
  Moon,
  PanelRight,
  Signal,
  Sun,
  Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { useKeymap } from "../../../../app/keyboard/useKeymap";
import type { TaskCommandId } from "../../../../app/commands/taskCommand.types";
import { ContextMenu } from "../../../../design-system/components";
import type { TasksController } from "../../hooks/useTasksController";

export interface TaskMenuState {
  position: { x: number; y: number };
  origin: HTMLElement;
}

interface TaskListMenuProps {
  tasks: TasksController;
  state: TaskMenuState | null;
  onClose: () => void;
}

type Entry = [TaskCommandId, string, LucideIcon, { separator?: boolean; nested?: boolean }?];

const ENTRIES: readonly Entry[] = [
  ["task.open", "Open details", PanelRight, { nested: true }],
  ["task.scheduleToday", "Schedule for today", Sun, { separator: true }],
  ["task.schedule", "Schedule…", CalendarClock],
  ["task.plan", "Place in calendar", CalendarPlus],
  ["task.due", "Due date…", Flag],
  ["task.someday", "Move to Someday", Moon],
  ["task.move", "Move to list…", FolderInput, { separator: true }],
  ["task.priority", "Priority…", Signal],
  ["task.tag", "Tags…", Hash],
  ["task.convert", "Turn into a task", CalendarDays, { nested: true }],
  ["task.duplicate", "Duplicate", CopyPlus, { separator: true, nested: true }],
];

const SUBTASK_ONLY: TaskCommandId = "task.convert";

export function TaskListMenu({ tasks, state, onClose }: TaskListMenuProps) {
  const { hint } = useKeymap();
  const { targets } = tasks.selection;
  const selected = targets.flatMap((id) => tasks.index.data.tasks.get(id) ?? []);
  const nested = selected.length > 0 && selected.every((task) => task.parentId);
  const closed = selected.every((task) => task.completedAt);
  const item = (id: TaskCommandId, label: string, icon: LucideIcon, separatorBefore = false) => ({
    id,
    label,
    icon,
    separatorBefore,
    shortcut: hint(id) || undefined,
    onSelect: () => {
      onClose();
      tasks.run(id);
    },
  });

  if (!state) return null;

  return (
    <ContextMenu
      open
      position={state.position}
      label={targets.length > 1 ? `Actions for ${targets.length} tasks` : "Task actions"}
      returnFocus={state.origin}
      onClose={onClose}
      items={[
        item("task.toggle", closed ? "Reopen" : "Complete", closed ? Circle : CircleCheck),
        ...ENTRIES.filter(([id, , , options]) =>
          nested ? options?.nested : id !== SUBTASK_ONLY,
        ).map(([id, label, icon, options]) => item(id, label, icon, options?.separator)),
        { ...item("task.delete", "Delete", Trash2, true), destructive: true },
      ]}
    />
  );
}
