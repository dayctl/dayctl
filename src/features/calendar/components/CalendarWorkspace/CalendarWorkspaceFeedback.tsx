import type { useCalendarEvents } from "../../../events/hooks/useCalendarEvents";
import type { useCalendarManipulation } from "../../hooks/useCalendarManipulation";
import type { useEventReschedule } from "../../hooks/useEventReschedule";
import { useCalendarMetadata } from "../../../calendars/calendarColorContext";
import { isProviderSource, rescheduleRestrictions } from "../../../events/utils/seriesCapabilities";
import { CalendarRescheduleScope } from "./CalendarRescheduleScope";
import { CalendarManipulationFeedback } from "../CalendarManipulationFeedback/CalendarManipulationFeedback";
import { CalendarStorageNotice } from "../CalendarStorageNotice/CalendarStorageNotice";

interface CalendarWorkspaceFeedbackProps {
  store: ReturnType<typeof useCalendarEvents>;
  reschedule: ReturnType<typeof useEventReschedule>;
  manipulation: ReturnType<typeof useCalendarManipulation>;
}

export function CalendarWorkspaceFeedback({
  store,
  reschedule,
  manipulation,
}: CalendarWorkspaceFeedbackProps) {
  const calendar = useCalendarMetadata(reschedule.scopePrompt?.before.calendarId);

  return (
    <>
      <CalendarManipulationFeedback
        manipulation={manipulation.state}
        notice={reschedule.notice}
        onUndo={() => void reschedule.undo()}
        onRetry={() => void reschedule.retry()}
        onDismiss={reschedule.dismiss}
      />

      {reschedule.scopePrompt && (
        <CalendarRescheduleScope
          eventId={reschedule.scopePrompt.before.id}
          unavailable={rescheduleRestrictions(
            reschedule.scopePrompt.before,
            reschedule.scopePrompt.input,
            isProviderSource(calendar?.source),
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
    </>
  );
}
