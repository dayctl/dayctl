import type { FixtureBridge } from "./overlapBridge";
import type { FixtureReminder } from "./overlapEvents";

export function installFixtureReminders(reminders: FixtureReminder[]) {
  const { handlers, emit } = (window as unknown as { fixture: FixtureBridge }).fixture;
  let active = reminders.map(({ start, ...reminder }) => ({
    ...reminder,
    allDay: false,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(new Date(start).getTime() + 3_600_000).toISOString(),
    remindAt: new Date(start).toISOString(),
    missed: false,
    unread: true,
  }));
  let history: typeof active = [];
  const settle = (id: string, keep: boolean) => {
    const settled = active.filter((reminder) => reminder.id === id);
    active = active.filter((reminder) => reminder.id !== id);
    if (keep) history = [...settled, ...history];
    emit("dayctl://reminders-changed");
  };
  const backend: FixtureBridge["handlers"] = {
    list_reminders: () => ({ active, history }),
    snooze_reminder: ({ id }: { id: string }) => settle(id, false),
    dismiss_reminder: ({ id }: { id: string }) => settle(id, true),
    mark_reminders_read: () => {
      history = history.map((reminder) => ({ ...reminder, unread: false }));
      emit("dayctl://reminders-changed");
    },
    clear_reminder_history: () => {
      history = [];
      emit("dayctl://reminders-changed");
    },
    notification_permission: () => "notDetermined",
    send_test_notification: () => false,
  };

  Object.assign(handlers, backend);
}
