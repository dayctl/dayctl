import { useState } from "react";

import { Button } from "../../../../design-system/components";
import { tauriReminders } from "../../../../platform/tauri/reminders";
import type { NotificationPermission } from "../../../../platform/tauri/reminders";
import { useNotificationPermission } from "../../hooks/useNotificationPermission";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SettingsField } from "../SettingsField";

const DESCRIPTIONS: Readonly<Record<NotificationPermission, string>> = {
  unsupported: "This build cannot send macOS notifications. The installed app can.",
  notDetermined: "macOS asks once whether dayctl may notify you.",
  denied: "Notifications are turned off for dayctl in System Settings.",
  authorized: "Sounds, banners and Focus follow System Settings.",
};

export function SettingsNotificationsPermission() {
  const permission = useNotificationPermission();
  const [failed, setFailed] = useState(false);

  if (!permission) return null;

  function run(task: Promise<void>) {
    setFailed(false);
    task.catch(() => setFailed(true));
  }

  return (
    <SettingsField
      id={SETTINGS_SEARCH_IDS.notificationPermission}
      description={DESCRIPTIONS[permission]}
      error={failed ? "Open System Settings > Notifications to change this." : undefined}
    >
      {permission === "notDetermined" ? (
        <Button size="compact" onClick={() => run(tauriReminders.requestPermission())}>
          Allow notifications
        </Button>
      ) : permission === "unsupported" ? (
        <span className="text-sm text-secondary">Not available</span>
      ) : (
        <Button size="compact" onClick={() => run(tauriReminders.openSystemSettings())}>
          Open System Settings
        </Button>
      )}
    </SettingsField>
  );
}
