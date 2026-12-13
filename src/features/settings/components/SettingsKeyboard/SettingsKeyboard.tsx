import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SettingsSection } from "../SettingsSection";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsKeyboardShortcuts } from "./SettingsKeyboardShortcuts";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsKeyboard() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="General">
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.vimMode}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.vimMode].label}
          checked={preferences.vimEnabled}
          onCheckedChange={(vimEnabled) => update({ vimEnabled })}
        />
      </SettingsSection>

      <SettingsSection title="Keyboard shortcuts">
        <SettingsKeyboardShortcuts />
      </SettingsSection>
    </>
  );
}
