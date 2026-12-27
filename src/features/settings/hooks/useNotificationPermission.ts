import { useEffect, useState } from "react";

import { tauriReminders } from "../../../platform/tauri/reminders";
import type { NotificationPermission } from "../../../platform/tauri/reminders";

export function useNotificationPermission(): NotificationPermission | null {
  const [permission, setPermission] = useState<NotificationPermission | null>(null);

  useEffect(() => {
    if (!tauriReminders.supported()) return;

    let active = true;
    const refresh = () =>
      void tauriReminders.permission().then(
        (next) => active && setPermission(next),
        () => undefined,
      );
    const stop = tauriReminders.subscribe(refresh);

    refresh();
    window.addEventListener("focus", refresh);

    return () => {
      active = false;
      stop();
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return permission;
}
