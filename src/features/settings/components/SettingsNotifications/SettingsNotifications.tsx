import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { ReminderFields } from "../../../events/components/ReminderFields/ReminderFields";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import {
  ALERT_HISTORY_OPTIONS,
  MISSED_REMINDER_OPTIONS,
  parseHistoryDays,
  parseSnooze,
  SNOOZE_OPTIONS,
} from "../../utils/settingsOptions";
import { SettingsField } from "../SettingsField";
import { SettingsSection } from "../SettingsSection";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsNotificationsPermission } from "./SettingsNotificationsPermission";
import { SettingsNotificationsTest } from "./SettingsNotificationsTest";

export function SettingsNotifications() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="Alerts">
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.nativeAlerts}
          checked={preferences.nativeAlerts}
          onCheckedChange={(nativeAlerts) => update({ nativeAlerts })}
        />
        {preferences.nativeAlerts && <SettingsNotificationsPermission />}
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.inAppAlerts}
          checked={preferences.inAppAlerts}
          onCheckedChange={(inAppAlerts) => update({ inAppAlerts })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.alertSound}
          checked={preferences.alertSound}
          disabled={!preferences.nativeAlerts}
          onCheckedChange={(alertSound) => update({ alertSound })}
        />
        <SettingsNotificationsTest />
      </SettingsSection>
      <SettingsSection title="Reminders for new events">
        <SettingsField id={SETTINGS_SEARCH_IDS.defaultReminders}>
          <div role="group" aria-label="Events with a time">
            <ReminderFields
              value={preferences.defaultReminders}
              allDay={false}
              onChange={(defaultReminders) => update({ defaultReminders })}
            />
          </div>
        </SettingsField>
        <SettingsField id={SETTINGS_SEARCH_IDS.allDayReminders}>
          <div role="group" aria-label="All-day events">
            <ReminderFields
              value={preferences.allDayReminders}
              allDay
              onChange={(allDayReminders) => update({ allDayReminders })}
            />
          </div>
        </SettingsField>
      </SettingsSection>
      <SettingsSection title="Menu bar">
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.showMenuBar}
          checked={preferences.showMenuBar}
          onCheckedChange={(showMenuBar) => update({ showMenuBar })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.menuBarCountdown}
          checked={preferences.menuBarCountdown}
          disabled={!preferences.showMenuBar}
          onCheckedChange={(menuBarCountdown) => update({ menuBarCountdown })}
        />
      </SettingsSection>
      <SettingsSection title="Delivery" advanced>
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.runInBackground}
          checked={preferences.runInBackground}
          onCheckedChange={(runInBackground) => update({ runInBackground })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.syncedReminders}
          checked={preferences.syncedReminders}
          onCheckedChange={(syncedReminders) => update({ syncedReminders })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.alertDetails}
          checked={preferences.alertDetails}
          onCheckedChange={(alertDetails) => update({ alertDetails })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.snoozeMinutes}
          value={String(preferences.snoozeMinutes)}
          options={SNOOZE_OPTIONS}
          onChange={(value) => update({ snoozeMinutes: parseSnooze(value) })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.missedReminders}
          value={preferences.missedReminders}
          options={MISSED_REMINDER_OPTIONS}
          onChange={(missedReminders) => update({ missedReminders })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.alertHistory}
          value={String(preferences.alertHistoryDays)}
          options={ALERT_HISTORY_OPTIONS}
          onChange={(value) => update({ alertHistoryDays: parseHistoryDays(value) })}
        />
      </SettingsSection>
    </>
  );
}
