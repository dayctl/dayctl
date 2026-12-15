import { getDateKey } from "../../../../shared/calendarDate";
import type { EventOverlayController } from "../../../events/hooks/useEventOverlay";
import type { useCalendarEvents } from "../../../events/hooks/useCalendarEvents";
import type { useCalendarManipulation } from "../../hooks/useCalendarManipulation";
import type { useCalendarNavigation } from "../../hooks/useCalendarNavigation";
import type { useCalendarTouch } from "../../hooks/useCalendarTouch";
import type { useEventReschedule } from "../../hooks/useEventReschedule";
import { useCalendarMetadata } from "../../../calendars/calendarColorContext";
import { rescheduleRestrictions } from "../../../events/utils/seriesCapabilities";
import { CalendarRescheduleScope } from "./CalendarRescheduleScope";
import { CalendarEventMenu } from "../CalendarEventMenu/CalendarEventMenu";
import { CalendarManipulationFeedback } from "../CalendarManipulationFeedback/CalendarManipulationFeedback";
import { CalendarStorageNotice } from "../CalendarStorageNotice/CalendarStorageNotice";

interface CalendarWorkspaceFeedbackProps {
  store: ReturnType<typeof useCalendarEvents>;
  overlay: EventOverlayController;
  reschedule: ReturnType<typeof useEventReschedule>;
  manipulation: ReturnType<typeof useCalendarManipulation>;
  touch: ReturnType<typeof useCalendarTouch>;
  view: ReturnType<typeof useCalendarNavigation>["view"];
}

export function CalendarWorkspaceFeedback({
  store,
  overlay,
  reschedule,
  manipulation,
  touch,
  view,
}: CalendarWorkspaceFeedbackProps) {
  const { menu, closeMenu, resize } = touch;
  const calendar = useCalendarMetadata(reschedule.scopePrompt?.before.calendarId);
  const menuEvent = store.events.find((event) => event.id === menu?.eventId);

  return (
    <>
      <CalendarManipulationFeedback
        manipulation={manipulation.state}
        notice={reschedule.notice}
        onUndo={() => void reschedule.undo()}
        onDismiss={reschedule.dismiss}
      />

      {reschedule.scopePrompt && (
        <CalendarRescheduleScope
          unavailable={rescheduleRestrictions(
            reschedule.scopePrompt.before,
            reschedule.scopePrompt.input,
            calendar?.source === "google",
          )}
          onChoose={(scope) => void reschedule.chooseScope(scope)}
          onCancel={reschedule.cancelScope}
        />
      )}

      <CalendarStorageNotice
        loadState={store.loadState}
        subscriptionError={store.subscriptionError}
        failedSeries={store.failures.length}
        onRetry={store.retry}
      />

      {menu && (
        <CalendarEventMenu
          target={menu}
          onClose={closeMenu}
          onEdit={
            menuEvent?.readOnly
              ? undefined
              : (eventId) =>
                  overlay.show(eventId, { source: "calendar", date: getDateKey(menu.date) }, "edit")
          }
          onDelete={(eventId) =>
            overlay.confirmDelete(eventId, { source: "calendar", date: getDateKey(menu.date) })
          }
          onResize={
            view !== "month" && !menuEvent?.allDay && !menuEvent?.readOnly ? resize : undefined
          }
        />
      )}
    </>
  );
}
