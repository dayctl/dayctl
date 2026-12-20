import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { APPEARANCE_OPTIONS, MOTION_OPTIONS } from "../../utils/settingsOptions";
import { SettingsSection } from "../SettingsSection";
import { SettingsTypography } from "./SettingsTypography";
import { SettingsThemePicker } from "./SettingsThemePicker";
import { SettingsSelect } from "../SettingsSelect";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsAppearance() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="Color">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.colorMode}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.colorMode].label}
          value={preferences.appearance}
          options={APPEARANCE_OPTIONS}
          onChange={(appearance) => update({ appearance })}
        />
      </SettingsSection>
      <SettingsSection title="Theme">
        <SettingsThemePicker />
      </SettingsSection>
      <SettingsSection title="Typography">
        <SettingsTypography />
      </SettingsSection>
      <SettingsSection title="Motion">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.animations}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.animations].label}
          description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.animations].description}
          value={preferences.motion}
          options={MOTION_OPTIONS}
          onChange={(motion) => update({ motion })}
        />
      </SettingsSection>
    </>
  );
}
