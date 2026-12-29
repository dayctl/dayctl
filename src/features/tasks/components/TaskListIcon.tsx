import { getCalendarColorStyle } from "../../calendars/calendarColor";
import type { TaskList } from "../task.types";
import { TASK_LIST_ICONS } from "./taskListIcons";

interface TaskListIconProps {
  list: Pick<TaskList, "icon" | "color">;
  className: string;
}

export function TaskListIcon({ list, className }: TaskListIconProps) {
  const { icon: Icon } = TASK_LIST_ICONS[list.icon] ?? TASK_LIST_ICONS.list;

  return (
    <Icon
      className={`${className} shrink-0 text-[var(--calendar-color)]`}
      style={getCalendarColorStyle(list.color)}
      aria-hidden="true"
    />
  );
}
