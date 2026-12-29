import { ChevronLeft, ChevronRight } from "lucide-react";
import type { RefObject } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { IconButton, ResizeHandle } from "../../../../design-system/components";
import { addDays, calendarDateToLocalDate, getDateKey } from "../../../../shared/calendarDate";
import { useStableCallback } from "../../../../shared/useStableCallback";
import { TimeGrid } from "../../../calendar/components/TimeGrid/TimeGrid";
import { CalendarTaskToggleContext } from "../../../calendar/context/calendarTaskContext";
import type { CalendarScreenState } from "../../../calendar/hooks/useCalendarScreenState";
import type { CalendarEvent } from "../../../events/event.types";
import { PLANNER_WIDTH } from "../../hooks/useTaskInspector";
import type { TasksController } from "../../hooks/useTasksController";
import { formatDayHeading } from "../../utils/taskDates";
import "./TaskPlanner.css";

interface TaskPlannerProps {
  tasks: TasksController;
  calendar: CalendarScreenState;
  paneRef: RefObject<HTMLDivElement | null>;
}

export function TaskPlanner({ tasks, calendar, paneRef }: TaskPlannerProps) {
  const { index, inspector, selection, actions } = tasks;
  const { taskBlockDuration } = usePreferences().preferences;
  const { navigation, visibleEvents } = calendar;
  const day = getDateKey(navigation.selectedDate);

  const onSelectDate = useStableCallback(navigation.selectVisibleDate);
  const onSelectEvent = useStableCallback((event: CalendarEvent, date: Date) => {
    tasks.run("calendar.open");
    calendar.actions.showEvent(event, date);
  });
  const onCreate = useStableCallback((date: Date, minute: number) => {
    const task = index.data.tasks.get(selection.cursor ?? "");
    if (!task || task.parentId || task.completedAt) return;
    actions.addBlock(task.id, {
      date: getDateKey(date),
      minute,
      duration: task.estimateMinutes ?? taskBlockDuration,
    });
  });
  const onShowMore = useStableCallback(() => tasks.run("calendar.open"));

  return (
    <aside id="task-planner" className="task-planner" aria-label="Day plan">
      <ResizeHandle
        className="task-inspector__resize"
        label="Resize day plan"
        controls="task-planner"
        shellRef={paneRef}
        width={inspector.plannerWidth}
        limits={PLANNER_WIDTH}
        property="--planner-width"
        edge="start"
        onResize={inspector.setPlannerWidth}
      />
      <div className="task-planner__heading">
        <h2>{formatDayHeading(day, index.today)}</h2>
        {day !== index.today && (
          <button
            type="button"
            className="task-inspector__add"
            onClick={() => onSelectDate(calendarDateToLocalDate(index.today))}
          >
            Today
          </button>
        )}
        <IconButton
          icon={ChevronLeft}
          size="compact"
          aria-label="Previous day"
          onClick={() => onSelectDate(addDays(navigation.selectedDate, -1))}
        />
        <IconButton
          icon={ChevronRight}
          size="compact"
          aria-label="Next day"
          onClick={() => onSelectDate(addDays(navigation.selectedDate, 1))}
        />
      </div>
      <CalendarTaskToggleContext.Provider value={tasks.toggle}>
        <TimeGrid
          view="day"
          selectedDate={navigation.selectedDate}
          events={visibleEvents}
          selectedEventId={null}
          onSelectDate={onSelectDate}
          onCreateEvent={onCreate}
          onSelectEvent={onSelectEvent}
          onShowMore={onShowMore}
        />
      </CalendarTaskToggleContext.Provider>
    </aside>
  );
}
