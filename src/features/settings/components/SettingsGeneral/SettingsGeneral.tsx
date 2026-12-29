import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { formatLocalDate } from "../../../../shared/dateFormat";
import { formatClockTime } from "../../../../shared/formatters";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { DATE_FORMAT_OPTIONS, TIME_FORMAT_OPTIONS } from "../../utils/settingsOptions";
import { STARTUP_WORKSPACE_OPTIONS } from "../../utils/taskSettingsOptions";
import { SettingsField } from "../SettingsField";
import { SettingsSection } from "../SettingsSection";
import { SettingsSegmented } from "../SettingsSegmented";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsGeneralLoginItem } from "./SettingsGeneralLoginItem";
import { SettingsGeneralWindow } from "./SettingsGeneralWindow";

export function SettingsGeneral() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="Startup">
        <SettingsGeneralLoginItem />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.startupWorkspace}
          value={preferences.startupWorkspace}
          options={STARTUP_WORKSPACE_OPTIONS}
          onChange={(startupWorkspace) => update({ startupWorkspace })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.restoreSession}
          checked={preferences.restoreSession}
          onCheckedChange={(restoreSession) => update({ restoreSession })}
        />
        <SettingsGeneralWindow />
      </SettingsSection>
      <SettingsSection title="Date and time">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.dateFormat}
          value={preferences.dateFormat}
          options={DATE_FORMAT_OPTIONS}
          onChange={(dateFormat) => update({ dateFormat })}
        />
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.timeFormat}
          value={preferences.timeFormat}
          options={TIME_FORMAT_OPTIONS}
          onChange={(timeFormat) => update({ timeFormat })}
        />
        <SettingsField label="Preview">
          <span className="text-sm tabular-nums text-secondary">
            {formatLocalDate(new Date(), preferences.dateFormat)},{" "}
            {formatClockTime(new Date(), preferences.timeFormat)}
          </span>
        </SettingsField>
      </SettingsSection>
    </>
  );
}
