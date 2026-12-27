import { useState } from "react";

import { usePreferences } from "../../app/preferences/PreferencesProvider";
import { Button, Snackbar } from "../../design-system/components";
import { formatEventTitle } from "../../shared/formatters";
import { useCurrentTime } from "../../shared/useCurrentTime";
import { useReminders } from "./reminderContext";
import { describeReminder } from "./reminderText";

import "./ReminderAlerts.css";

const SHOWN = 3;

export function ReminderAlerts() {
  const reminders = useReminders();
  const { active, open, snooze, dismiss } = reminders;
  const { snoozeMinutes, dateFormat, timeFormat } = usePreferences().preferences;
  const now = useCurrentTime();
  const [failed, setFailed] = useState<string | null>(null);

  if (active.length === 0) return null;

  function run(id: string, task: Promise<void>) {
    setFailed(null);
    task.catch(() => setFailed(id));
  }

  return (
    <div className="reminder-alerts" role="region" aria-label="Reminders">
      {active.slice(0, SHOWN).map((reminder) => {
        const { id, eventId, title, missed } = reminder;
        const text = describeReminder(reminder, { now, dateFormat, timeFormat });

        return (
          <Snackbar
            key={id}
            urgent
            label={missed ? "Missed reminder" : "Reminder"}
            title={formatEventTitle(title)}
            detail={
              failed === id
                ? "This reminder could not be changed. Try again."
                : missed
                  ? `Missed reminder: ${text}`
                  : text
            }
            onClose={() => run(id, dismiss(id))}
          >
            {eventId && (
              <>
                <Button
                  size="compact"
                  variant="quiet"
                  title={`Remind me again in ${snoozeMinutes} minutes`}
                  onClick={() => run(id, snooze(id))}
                >
                  Snooze
                </Button>
                <Button size="compact" variant="accent" onClick={() => run(id, open(reminder))}>
                  Open
                </Button>
              </>
            )}
          </Snackbar>
        );
      })}
      {active.length > SHOWN && (
        <div className="reminder-alerts__more ds-popover">
          <Button
            size="compact"
            variant="quiet"
            onClick={() => active.forEach(({ id }) => run(id, dismiss(id)))}
          >
            Dismiss all {active.length} reminders
          </Button>
        </div>
      )}
    </div>
  );
}
