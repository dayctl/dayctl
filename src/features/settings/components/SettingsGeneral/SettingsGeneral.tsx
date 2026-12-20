import { formatLocalDate } from "../../../../shared/dateFormat";
import { formatClockTime } from "../../../../shared/formatters";
import { SettingsField } from "../SettingsField";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SettingsSection } from "../SettingsSection";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { DATE_FORMAT_OPTIONS, TIME_FORMAT_OPTIONS } from "../../utils/settingsOptions";
import { SettingsGeneralLoginItem } from "./SettingsGeneralLoginItem";
import { SettingsGeneralWindow } from "./SettingsGeneralWindow";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsGeneral() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="Application">
        <SettingsGeneralLoginItem />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.restoreSession}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.restoreSession].label}
          description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.restoreSession].description}
          checked={preferences.restoreSession}
          onCheckedChange={(restoreSession) => update({ restoreSession })}
        />
      </SettingsSection>
      <SettingsSection title="Regional formats">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.dateFormat}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.dateFormat].label}
          value={preferences.dateFormat}
          options={DATE_FORMAT_OPTIONS}
          onChange={(dateFormat) => update({ dateFormat })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.timeFormat}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.timeFormat].label}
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
      <SettingsGeneralWindow />
    </>
  );
}
