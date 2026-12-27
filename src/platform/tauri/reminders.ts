import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type NotificationPermission = "unsupported" | "notDetermined" | "denied" | "authorized";

export interface ReminderDelivery {
  id: string;
  eventId: string;
  title: string;
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  remindAt: string;
  missed: boolean;
  unread: boolean;
}

export interface ReminderDeliveries {
  active: readonly ReminderDelivery[];
  history: readonly ReminderDelivery[];
}

export type CalendarEventTarget = Pick<ReminderDelivery, "eventId" | "startsAt" | "allDay">;

function subscribe(event: string, handler: () => void): () => void {
  if (!isTauri()) return () => undefined;

  let active = true;
  const unlisten = listen(event, () => {
    if (active) handler();
  });

  return () => {
    active = false;
    void unlisten.then((stop) => stop()).catch(() => undefined);
  };
}

export const tauriReminders = {
  supported: (): boolean => isTauri(),
  permission: (): Promise<NotificationPermission> => invoke("notification_permission"),
  requestPermission: (): Promise<void> => invoke("request_notification_permission"),
  openSystemSettings: (): Promise<void> => invoke("open_notification_settings"),
  sendTest: (): Promise<boolean> => invoke("send_test_notification"),
  list: (): Promise<ReminderDeliveries> => invoke("list_reminders"),
  snooze: (id: string, minutes?: number): Promise<void> =>
    invoke("snooze_reminder", { id, minutes }),
  dismiss: (id: string): Promise<void> => invoke("dismiss_reminder", { id }),
  clearHistory: (id?: string): Promise<void> => invoke("clear_reminder_history", { id }),
  markRead: (): Promise<void> => invoke("mark_reminders_read"),
  open: ({ eventId, startsAt, allDay }: CalendarEventTarget): Promise<void> =>
    invoke("open_calendar_event", { target: { eventId, startsAt, allDay } }),
  takePendingOpen: (): Promise<CalendarEventTarget | null> => invoke("take_pending_open"),
  subscribe: (onChange: () => void) => subscribe("dayctl://reminders-changed", onChange),
  subscribeToOpen: (onOpen: () => void) => subscribe("dayctl://open-event", onOpen),
};
