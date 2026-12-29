import { useMemo, useRef, useState } from "react";

import { moveRegionFocus, useRegionHandler } from "../../../../app/keyboard/regions";
import { SidebarSection } from "../../../../app/layouts/SidebarSection";
import type { SidebarSectionMove } from "../../../../app/layouts/SidebarSection";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { Select } from "../../../../design-system/components";
import { usePointerDrag } from "../../../../shared/interactions/usePointerDrag";
import { readStoredValue, writeStoredValue } from "../../../../shared/storedValue";
import type { TasksController } from "../../../tasks/hooks/useTasksController";
import { createDraggedTask } from "../../../tasks/utils/taskCalendarItems";
import { getTaskLists } from "../../../tasks/utils/taskLists";
import { getKnownView, isTaskViewId } from "../../../tasks/utils/taskViewState";
import { TASK_VIEW_LABELS } from "../../../tasks/utils/taskViews";
import type { TaskViewId } from "../../../tasks/utils/taskViews";
import { getUnplannedTasks } from "../../../tasks/utils/unplannedTasks";
import type { CalendarDragHandler, CalendarDragSession } from "../../utils/calendarGesture.types";
import { CalendarSidebarTask } from "./CalendarSidebarTask";
import "./CalendarSidebarTasks.css";

const STORAGE_KEY = "dayctl.calendar.tasks.v1";
const SHOWN = 50;
const SOURCES = ["today", "inbox", "anytime"] as const;

interface CalendarSidebarTasksSectionProps {
  tasks: TasksController;
  onDrag: CalendarDragHandler | undefined;
  move: SidebarSectionMove;
  expanded: boolean;
  onToggle: () => void;
}

function loadSource(): TaskViewId {
  const stored = readStoredValue(STORAGE_KEY);

  return isTaskViewId(stored) ? stored : "today";
}

export function CalendarSidebarTasksSection({
  tasks,
  onDrag,
  move,
  expanded,
  onToggle,
}: CalendarSidebarTasksSectionProps) {
  const { index, snapshot } = tasks;
  const { taskBlockDuration } = usePreferences().preferences;
  const container = useRef<HTMLDivElement>(null);
  const [stored, setStored] = useState(loadSource);
  const source = getKnownView(index, stored);
  const unplanned = useMemo(() => getUnplannedTasks(index, source), [index, source]);

  const shown = unplanned.slice(0, SHOWN);

  useRegionHandler(container, (command, item) => {
    const id = item.closest<HTMLElement>("[data-task-drag]")?.dataset.taskDrag;
    if (!id) return false;

    switch (command) {
      case "task.place":
      case "task.plan":
        tasks.startPlan(id);
        return true;
      case "task.toggle":
        moveRegionFocus(item);
        tasks.toggle([id]);
        return true;
      case "event.open":
      case "event.edit":
        tasks.reveal(id);
        return true;
      default:
        return false;
    }
  });

  usePointerDrag(container, "[data-task-drag]", (element, origin) => {
    const task = index.data.tasks.get(element.dataset.taskDrag ?? "");
    if (!task || !onDrag) return null;

    const event = createDraggedTask(task, taskBlockDuration, new Date());
    let session: CalendarDragSession = {
      kind: "move",
      eventId: event.id,
      sourceDate: index.today,
      origin,
      position: origin,
      incoming: { event, element },
    };
    onDrag("start", session);

    return {
      move: (position) => onDrag("move", (session = { ...session, position })),
      drop: () => onDrag("end", session),
      cancel: () => onDrag("cancel", session),
    };
  });

  return (
    <SidebarSection
      move={move}
      title="Tasks"
      expanded={expanded}
      onToggle={onToggle}
      actions={
        <Select
          label="Tasks to show"
          size="compact"
          className="calendar-sidebar__task-source"
          value={source}
          options={[
            ...SOURCES.map((view) => ({
              value: view,
              label: TASK_VIEW_LABELS[view],
            })),
            ...getTaskLists(index.data.lists).map((list) => ({
              value: `list:${list.id}` as TaskViewId,
              label: list.name,
            })),
          ]}
          onChange={(view) => {
            setStored(view);
            writeStoredValue(STORAGE_KEY, view);
          }}
        />
      }
    >
      <div ref={container} data-region-handler>
        {unplanned.length > 0 && (
          <div role="list" aria-label="Tasks to plan">
            {shown.map((task) => (
              <CalendarSidebarTask
                key={task.id}
                task={task}
                today={index.today}
                onOpen={tasks.reveal}
                onToggle={tasks.toggle}
              />
            ))}
          </div>
        )}
        {unplanned.length > SHOWN && (
          <button
            type="button"
            className="calendar-sidebar__tasks-note"
            onClick={() => tasks.open(source)}
          >
            Show all {unplanned.length}
          </button>
        )}
        {unplanned.length === 0 && snapshot.status === "ready" && (
          <p className="calendar-sidebar__tasks-note">Nothing left to plan.</p>
        )}
        {snapshot.status === "failed" && (
          <button
            type="button"
            className="calendar-sidebar__tasks-note"
            onClick={() => void tasks.store.load()}
          >
            Unable to load tasks. Try again
          </button>
        )}
      </div>
    </SidebarSection>
  );
}
