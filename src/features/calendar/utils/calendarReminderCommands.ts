import type { CommandRegistry } from "../../../app/commands/command.types";
import type { ReminderController } from "../../reminders/reminderContext";
import { formatEventTitle } from "../../../shared/formatters";
import { SNOOZE_OPTIONS } from "../../settings/utils/settingsOptions";

interface ReminderCommandContext {
  reminders: ReminderController;
  snoozeMinutes: number;
  run: (title: string, task: Promise<void>) => void;
}

const UNAVAILABLE = "Reminders are only available in the installed app.";

export function createReminderCommands({
  reminders,
  snoozeMinutes,
  run,
}: ReminderCommandContext): CommandRegistry {
  const { active, supported, snooze, dismiss, sendTest, setHistoryOpen } = reminders;
  const latest = active[active.length - 1] as (typeof active)[number] | undefined;
  const alert = {
    enabled: latest !== undefined,
    unavailable: supported ? "No reminder is showing." : UNAVAILABLE,
  };

  return {
    "notifications.history": {
      enabled: supported,
      unavailable: UNAVAILABLE,
      execute: () => setHistoryOpen(true),
    },
    "notifications.test": {
      enabled: supported,
      unavailable: UNAVAILABLE,
      execute: () =>
        run(
          "Test notification",
          sendTest().then(() => undefined),
        ),
    },
    "notifications.snooze": {
      ...alert,
      options: () =>
        SNOOZE_OPTIONS.map(({ value, label }) => ({
          value,
          label,
          title: `Snooze for ${label}`,
          selected: value === String(snoozeMinutes),
        })),
      execute: (_, minutes) =>
        latest &&
        run(
          formatEventTitle(latest.title),
          snooze(latest.id, minutes ? Number(minutes) : undefined),
        ),
    },
    "notifications.dismiss": {
      ...alert,
      execute: () => latest && run(formatEventTitle(latest.title), dismiss(latest.id)),
    },
  };
}
