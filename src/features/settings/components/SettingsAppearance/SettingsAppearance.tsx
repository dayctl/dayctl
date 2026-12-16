import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { APPEARANCE_OPTIONS, FONT_OPTIONS } from "../../utils/settingsOptions";
import { SettingsSection } from "../SettingsSection";
import { SettingsThemePicker } from "./SettingsThemePicker";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsAppearance() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="General">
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
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.fontFamily}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.fontFamily].label}
          value={preferences.font}
          options={FONT_OPTIONS}
          onChange={(font) => update({ font })}
        />
      </SettingsSection>
      <SettingsSection title="Motion">
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.animations}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.animations].label}
          description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.animations].description}
          checked={preferences.animationsEnabled}
          onCheckedChange={(animationsEnabled) => update({ animationsEnabled })}
        />
      </SettingsSection>
    </>
  );
}
