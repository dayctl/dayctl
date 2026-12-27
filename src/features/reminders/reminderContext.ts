import { createContext, useContext } from "react";

import type { ReminderDeliveries, ReminderDelivery } from "../../platform/tauri/reminders";

export interface ReminderController extends ReminderDeliveries {
  supported: boolean;
  unread: number;
  historyOpen: boolean;
  setHistoryOpen: (open: boolean) => void;
  open: (reminder: ReminderDelivery) => Promise<void>;
  snooze: (id: string, minutes?: number) => Promise<void>;
  dismiss: (id: string) => Promise<void>;
  clearHistory: (id?: string) => Promise<void>;
  sendTest: () => Promise<boolean>;
}

const unavailable = () => Promise.reject(new Error("Reminders need the installed app."));

export const ReminderContext = createContext<ReminderController>({
  supported: false,
  active: [],
  history: [],
  unread: 0,
  historyOpen: false,
  setHistoryOpen: () => undefined,
  open: unavailable,
  snooze: unavailable,
  dismiss: unavailable,
  clearHistory: unavailable,
  sendTest: unavailable,
});

export function useReminders(): ReminderController {
  return useContext(ReminderContext);
}
