import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsKeymap } from "./SettingsKeymap";
import { SettingsKeyboardShortcuts } from "./SettingsKeyboardShortcuts";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

const KEYMAPS = [
  { value: "standard", label: "Standard" },
  { value: "vim", label: "Vim" },
] as const;

export function SettingsKeyboard() {
  const { preferences, update } = usePreferences();
  const profile: KeyboardProfile = preferences.vimEnabled ? "vim" : "standard";

  return (
    <>
      <div className="settings-section">
        <div className="settings-section__content">
          <SettingsSelect<KeyboardProfile>
            id={SETTINGS_SEARCH_IDS.keymap}
            label="Keymap"
            value={profile}
            options={KEYMAPS}
            onChange={(value) => update({ vimEnabled: value === "vim" })}
          />

          <SettingsSwitch
            id={SETTINGS_SEARCH_IDS.shortcutHints}
            label="Shortcut hints"
            checked={preferences.shortcutHints}
            onCheckedChange={(shortcutHints) => update({ shortcutHints })}
          />
        </div>
      </div>

      <SettingsKeymap key={profile} profile={profile} />

      <SettingsKeyboardShortcuts profile={profile} />
    </>
  );
}
