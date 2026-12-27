import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SettingsSection } from "../SettingsSection";
import { SettingsSegmented } from "../SettingsSegmented";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsKeyboardShortcuts } from "./SettingsKeyboardShortcuts";
import { SettingsKeymap } from "./SettingsKeymap";

const KEYMAPS = [
  { value: "standard", label: "Standard" },
  { value: "vim", label: "Vim" },
] as const;

export function SettingsKeyboard() {
  const { preferences, update } = usePreferences();
  const profile: KeyboardProfile = preferences.vimEnabled ? "vim" : "standard";

  return (
    <>
      <SettingsSection title="Navigation" advanced>
        <SettingsSegmented<KeyboardProfile>
          id={SETTINGS_SEARCH_IDS.keymap}
          value={profile}
          options={KEYMAPS}
          onChange={(value) => update({ vimEnabled: value === "vim" })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.showCursor}
          checked={preferences.showCursor}
          onCheckedChange={(showCursor) => update({ showCursor })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.shortcutHints}
          checked={preferences.shortcutHints}
          onCheckedChange={(shortcutHints) => update({ shortcutHints })}
        />
      </SettingsSection>

      <SettingsKeymap key={profile} profile={profile} />

      <SettingsKeyboardShortcuts profile={profile} />
    </>
  );
}
