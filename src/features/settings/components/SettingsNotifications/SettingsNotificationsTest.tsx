import { useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { Button } from "../../../../design-system/components";
import { tauriReminders } from "../../../../platform/tauri/reminders";
import type { NotificationPermission } from "../../../../platform/tauri/reminders";
import { useNotificationPermission } from "../../hooks/useNotificationPermission";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SettingsField } from "../SettingsField";

const IN_APP_REASONS: Readonly<Record<NotificationPermission, string>> = {
  unsupported: "This build cannot send macOS notifications, so",
  notDetermined: "macOS has not been asked for permission yet, so",
  denied: "Notifications are turned off for dayctl in System Settings, so",
  authorized: "macOS did not accept the notification, so",
};

export function SettingsNotificationsTest() {
  const { nativeAlerts } = usePreferences().preferences;
  const permission = useNotificationPermission() ?? "unsupported";
  const [result, setResult] = useState<{ native?: boolean; error?: string }>({});
  const reason = nativeAlerts ? IN_APP_REASONS[permission] : "macOS notifications are off, so";

  function send() {
    setResult({});
    tauriReminders.sendTest().then(
      (native) => setResult({ native }),
      (error: { message?: string }) =>
        setResult({ error: error.message ?? "The test notification could not be sent." }),
    );
  }

  function describeResult(): string | undefined {
    if (result.native === undefined) return undefined;

    return result.native
      ? "Sent as a macOS notification."
      : `${reason} the test is an in-app alert in the calendar window.`;
  }

  return (
    <SettingsField
      id={SETTINGS_SEARCH_IDS.testNotification}
      description={describeResult()}
      error={result.error}
    >
      <Button size="compact" onClick={send}>
        Send test
      </Button>
    </SettingsField>
  );
}
