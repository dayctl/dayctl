import { X } from "lucide-react";

import { usePreferences } from "../../app/preferences/PreferencesProvider";
import { Button, Dialog, IconButton } from "../../design-system/components";
import { formatEventTitle } from "../../shared/formatters";
import { useCurrentTime } from "../../shared/useCurrentTime";
import { useReminders } from "./reminderContext";
import { describeReminder } from "./reminderText";

export function ReminderHistory() {
  const { history, historyOpen, setHistoryOpen, open, clearHistory } = useReminders();
  const { alertHistoryDays, dateFormat, timeFormat } = usePreferences().preferences;
  const now = useCurrentTime();
  const kept = `${alertHistoryDays} day${alertHistoryDays === 1 ? "" : "s"}`;

  return (
    <Dialog
      open={historyOpen}
      onOpenChange={setHistoryOpen}
      title="Notifications"
      description={
        alertHistoryDays === 0
          ? "History is turned off in the notification settings."
          : history.length === 0
            ? `No reminders in the last ${kept}.`
            : `Reminders from the last ${kept}.`
      }
      wide
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        document.getElementById("main-content")?.focus({ preventScroll: true });
      }}
    >
      {history.length > 0 && (
        <>
          <ul className="m-0 mb-3 flex max-h-[50dvh] list-none flex-col overflow-y-auto p-0">
            {history.map((reminder) => (
              <li key={reminder.id} className="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  className="flex min-h-control-touch min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-control border-0 bg-transparent px-2 py-1 text-left text-sm text-primary hover:bg-surface-hover"
                  onClick={() => {
                    setHistoryOpen(false);
                    void open(reminder).catch(() => undefined);
                  }}
                >
                  <span
                    className={`size-1.5 shrink-0 rounded-round ${reminder.unread ? "bg-accent" : "bg-transparent"}`}
                    aria-hidden="true"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className={`truncate ${reminder.unread ? "font-semibold" : ""}`}>
                      {reminder.unread && <span className="sr-only">Unread: </span>}
                      {formatEventTitle(reminder.title)}
                    </span>
                    <span className="truncate text-xs text-secondary tabular-nums">
                      {reminder.missed && "Missed. "}
                      {describeReminder(reminder, { now, dateFormat, timeFormat })}
                    </span>
                  </span>
                </button>
                <IconButton
                  icon={X}
                  size="compact"
                  aria-label={`Remove ${formatEventTitle(reminder.title)}`}
                  title="Remove"
                  onClick={() => void clearHistory(reminder.id).catch(() => undefined)}
                />
              </li>
            ))}
          </ul>
          <Button
            size="compact"
            variant="quiet"
            onClick={() => void clearHistory().catch(() => undefined)}
          >
            Clear all
          </Button>
        </>
      )}
    </Dialog>
  );
}
