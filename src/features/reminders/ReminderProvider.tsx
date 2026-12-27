import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { tauriReminders } from "../../platform/tauri/reminders";
import type { ReminderDeliveries } from "../../platform/tauri/reminders";
import { useStableCallback } from "../../shared/useStableCallback";
import { ReminderAlerts } from "./ReminderAlerts";
import { ReminderContext } from "./reminderContext";
import type { ReminderController } from "./reminderContext";
import { ReminderHistory } from "./ReminderHistory";

const NONE: ReminderDeliveries = { active: [], history: [] };

export function ReminderProvider({ children }: { children: ReactNode }) {
  const [deliveries, setDeliveries] = useState(NONE);
  const [historyOpen, setOpen] = useState(false);
  const request = useRef(0);
  const supported = tauriReminders.supported();

  const refresh = useStableCallback(async () => {
    const current = ++request.current;
    const listed = await tauriReminders.list().catch(() => null);

    if (current === request.current && listed) setDeliveries(listed);
  });

  const setHistoryOpen = useStableCallback((open: boolean) => {
    setOpen(open);
    if (!open && deliveries.history.some(({ unread }) => unread)) {
      void tauriReminders.markRead().catch(() => undefined);
    }
  });

  useEffect(() => {
    if (!supported) return;

    const reload = () => void refresh();
    const stop = tauriReminders.subscribe(reload);

    reload();
    window.addEventListener("focus", reload);

    return () => {
      stop();
      window.removeEventListener("focus", reload);
    };
  }, [supported, refresh]);

  const controller = useMemo<ReminderController>(
    () => ({
      ...deliveries,
      supported,
      unread: deliveries.history.filter(({ unread }) => unread).length,
      historyOpen,
      setHistoryOpen,
      open: async (reminder) => {
        await tauriReminders.dismiss(reminder.id);
        await tauriReminders.open(reminder);
      },
      snooze: tauriReminders.snooze,
      dismiss: tauriReminders.dismiss,
      clearHistory: tauriReminders.clearHistory,
      sendTest: tauriReminders.sendTest,
    }),
    [deliveries, supported, historyOpen, setHistoryOpen],
  );

  return (
    <ReminderContext value={controller}>
      {children}
      <ReminderAlerts />
      <ReminderHistory />
    </ReminderContext>
  );
}
