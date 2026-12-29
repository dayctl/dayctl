import { useContext } from "react";
import { Check, Flag } from "lucide-react";

import type { CalendarEvent } from "../../../events/event.types";
import { CalendarTaskToggleContext } from "../../context/calendarTaskContext";
import "./EventTaskMark.css";

export function describeTaskItem({ task, allDay }: CalendarEvent): string {
  if (!task) return "";

  return `, ${allDay ? "task due" : "task"}${task.completed ? ", completed" : ""}`;
}

export function EventTaskMark({ event }: { event: CalendarEvent }) {
  const toggle = useContext(CalendarTaskToggleContext);
  const { task } = event;

  if (!task) return null;
  if (event.allDay) return <Flag className="event-task-flag" aria-hidden="true" />;

  return (
    <span
      className="event-task-mark"
      data-completed={task.completed || undefined}
      aria-hidden="true"
      onClick={(click) => {
        click.stopPropagation();
        toggle([task.id]);
      }}
      onDoubleClick={(click) => click.stopPropagation()}
    >
      <Check aria-hidden="true" />
    </span>
  );
}
