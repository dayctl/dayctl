import { useRef } from "react";
import type { CSSProperties } from "react";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { CalendarScreenState } from "../../calendar/hooks/useCalendarScreenState";
import type { TasksController } from "../hooks/useTasksController";
import { TaskInspector } from "./TaskInspector/TaskInspector";
import { TaskList } from "./TaskList/TaskList";
import { TaskPlanner } from "./TaskPlanner/TaskPlanner";
import "./TasksWorkspace.css";

interface TasksWorkspaceProps {
  tasks: TasksController;
  calendar: CalendarScreenState;
}

export function TasksWorkspace({ tasks, calendar }: TasksWorkspaceProps) {
  const pane = useRef<HTMLDivElement>(null);
  const { inspector, visible } = tasks;
  const { taskLayout } = usePreferences().preferences;
  const planning = taskLayout === "planning" && inspector.wide && visible && !inspector.open;

  return (
    <div
      ref={pane}
      className="tasks-workspace"
      style={
        {
          "--inspector-width": `${inspector.width}px`,
          "--planner-width": `${inspector.plannerWidth}px`,
        } as CSSProperties
      }
    >
      <TaskList tasks={tasks} />
      {planning && <TaskPlanner tasks={tasks} calendar={calendar} paneRef={pane} />}
      <TaskInspector tasks={tasks} paneRef={pane} />
    </div>
  );
}
