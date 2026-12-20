import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { SettingsSection } from "../SettingsSection";
import { SettingsSelect } from "../SettingsSelect";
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
      <SettingsSection title="Input">
        <SettingsSelect<KeyboardProfile>
          id={SETTINGS_SEARCH_IDS.keymap}
          label="Keymap"
          value={profile}
          options={KEYMAPS}
          onChange={(value) => update({ vimEnabled: value === "vim" })}
        />
      </SettingsSection>

      <SettingsKeymap key={profile} profile={profile} />

      <SettingsKeyboardShortcuts profile={profile} />
    </>
  );
}
