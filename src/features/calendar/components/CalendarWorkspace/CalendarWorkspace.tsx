import { useMemo } from "react";
import type { RefObject } from "react";

import { useStableCallback } from "../../../../shared/useStableCallback";

import type { EventOverlayController } from "../../../events/hooks/useEventOverlay";
import type { useCalendarEvents } from "../../../events/hooks/useCalendarEvents";
import type { CalendarEventActions } from "../../hooks/useCalendarEventActions";
import type { useCalendarCommands } from "../../hooks/useCalendarCommands";
import { CalendarContextMenu } from "../CalendarContextMenu/CalendarContextMenu";
import type { useCalendarManipulation } from "../../hooks/useCalendarManipulation";
import type { useCalendarNavigation } from "../../hooks/useCalendarNavigation";
import type { useCalendarTouch } from "../../hooks/useCalendarTouch";
import type { useEventReschedule } from "../../hooks/useEventReschedule";
import { CalendarCreateButton } from "../CalendarCreateButton/CalendarCreateButton";
import { CalendarSchedulePanel } from "../CalendarSchedulePanel/CalendarSchedulePanel";
import { MonthView } from "../MonthView/MonthView";
import { TimeGrid } from "../TimeGrid/TimeGrid";
import { CalendarEventTransitions } from "./CalendarEventTransitions";
import { useCalendarPageMotion } from "../../hooks/useCalendarPageMotion";
import { CalendarPlanningNotice } from "./CalendarPlanningNotice";
import { CalendarWorkspaceFeedback } from "./CalendarWorkspaceFeedback";
import { EventHintsContext, getEventHintKey } from "../../context/eventHintsContext";
import { CalendarTaskToggleContext } from "../../context/calendarTaskContext";
import type { TasksController } from "../../../tasks/hooks/useTasksController";
import { EventPreviewSuppressedContext } from "../../context/eventPreviewContext";
import { CalendarEventPreviewProvider } from "../CalendarEventPreview/CalendarEventPreviewProvider";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";

interface CalendarWorkspaceProps {
  navigation: ReturnType<typeof useCalendarNavigation>;
  keyboard: ReturnType<typeof useCalendarCommands>;
  store: ReturnType<typeof useCalendarEvents>;
  overlay: EventOverlayController;
  reschedule: ReturnType<typeof useEventReschedule>;
  manipulation: ReturnType<typeof useCalendarManipulation>;
  touch: ReturnType<typeof useCalendarTouch>;
  actions: CalendarEventActions;
  gestureRef: RefObject<HTMLDivElement | null>;
  compact: boolean;
  scheduleOpen: boolean;
  onScheduleOpenChange: (open: boolean) => void;
  tasks: TasksController;
}

export function CalendarWorkspace({
  navigation,
  keyboard,
  store,
  overlay,
  reschedule,
  manipulation,
  touch,
  actions,
  gestureRef,
  compact,
  scheduleOpen,
  onScheduleOpenChange,
  tasks,
}: CalendarWorkspaceProps) {
  const { selectedDate, anchorDate, view, selectVisibleDate } = navigation;
  const { events } = store;
  useCalendarPageMotion(gestureRef, view, anchorDate, navigation.alignmentRevision);
  const { editing, state } = overlay;
  const manipulating = Boolean(manipulation.state);
  const selection = manipulation.state?.selection ?? keyboard.selection;
  const { showCursor } = usePreferences().preferences;
  const contextPanel = scheduleOpen && !compact;
  const cursorMinute =
    showCursor && !editing && !keyboard.eventFocusScope && !keyboard.eventHints.active
      ? keyboard.cursorMinute
      : null;
  const { active, prefix, targets } = keyboard.eventHints;

  const hintContext = useMemo(
    () => ({
      active,
      prefix,
      labels: new Map(
        targets.map(({ eventId, date, label }) => [getEventHintKey(eventId, date), label]),
      ),
    }),
    [active, prefix, targets],
  );
  const onSelectDate = useStableCallback(selectVisibleDate);
  const onSelectEvent = useStableCallback(actions.showEvent);
  const onCreateEvent = useStableCallback(actions.createAt);
  const onShowMoreDay = useStableCallback((date: Date) => {
    selectVisibleDate(date);
    onScheduleOpenChange(true);
  });
  const onShowMoreMonth = useStableCallback(() =>
    compact ? onScheduleOpenChange(true) : keyboard.run("calendar.view.day"),
  );
  const gridProps = {
    selectedDate,
    events: reschedule.pendingEvents.reduce<readonly (typeof events)[number][]>(
      (current, pending) =>
        current.map((event) => (event.id === pending.id ? { ...event, ...pending } : event)),
      events,
    ),
    selectedEventId: keyboard.selectedEventId,
    onSelectDate,
    onSelectEvent,
  };

  return (
    <div
      data-context-panel={contextPanel}
      className="calendar-surface relative flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden bg-background data-[context-panel=true]:flex-row short:flex-row"
    >
      <div
        ref={gestureRef}
        tabIndex={-1}
        className="calendar-gestures flex min-h-0 min-w-0 flex-1 flex-col outline-none"
      >
        <EventPreviewSuppressedContext.Provider
          value={state.mode !== "closed" || Boolean(touch.contextMenu.menu?.open)}
        >
          <CalendarTaskToggleContext.Provider value={tasks.toggle}>
            <EventHintsContext.Provider value={hintContext}>
              <CalendarEventTransitions
                events={events}
                scope={`${view} ${anchorDate.getTime()} ${store.loadState.status}`}
              >
                {view === "month" ? (
                  <CalendarEventPreviewProvider
                    events={gridProps.events}
                    disabled={Boolean(active) || manipulating}
                    resetKey={JSON.stringify([anchorDate, keyboard.selectedEventId])}
                  >
                    <MonthView
                      {...gridProps}
                      anchorDate={anchorDate}
                      selection={selection}
                      cursorEnabled={cursorMinute !== null}
                      onCreateEvent={onCreateEvent}
                      onShowMore={onShowMoreMonth}
                    />
                  </CalendarEventPreviewProvider>
                ) : (
                  <TimeGrid
                    {...gridProps}
                    view={view}
                    anchorDate={anchorDate}
                    slot={
                      editing || selection || keyboard.eventHints.active || keyboard.eventFocusScope
                        ? null
                        : touch.slot
                    }
                    selection={selection}
                    cursorMinute={cursorMinute}
                    onCreateEvent={onCreateEvent}
                    onShowMore={onShowMoreDay}
                    dragPreview={
                      manipulation.state?.preview ??
                      keyboard.planning.preview ??
                      (reschedule.scopePrompt ? reschedule.pending : null)
                    }
                    draggingEventId={
                      manipulation.state?.eventId ??
                      keyboard.planning.movingId ??
                      (reschedule.scopePrompt ? reschedule.pending?.id : null)
                    }
                    resizeEventId={touch.resizeEventId}
                  />
                )}
              </CalendarEventTransitions>
            </EventHintsContext.Provider>
          </CalendarTaskToggleContext.Provider>
        </EventPreviewSuppressedContext.Provider>
      </div>

      {scheduleOpen && (
        <CalendarSchedulePanel
          side={contextPanel}
          selectedDate={selectedDate}
          events={events}
          selectedEventId={keyboard.selectedEventId}
          onSelectEvent={actions.showTimelineEvent}
          onClose={() => onScheduleOpenChange(false)}
        />
      )}

      {compact && state.mode === "closed" && !manipulating && (
        <CalendarCreateButton onClick={() => keyboard.run("event.create")} />
      )}

      <CalendarWorkspaceFeedback
        store={store}
        reschedule={reschedule}
        manipulation={manipulation}
      />

      {keyboard.planning.active && <CalendarPlanningNotice planning={keyboard.planning} />}
      <CalendarContextMenu keyboard={keyboard} touch={touch} events={events} view={view} />
    </div>
  );
}
