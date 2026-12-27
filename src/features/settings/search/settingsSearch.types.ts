import type { KeyboardProfile } from "../../../app/keyboard/keymap";
import type { SettingsSectionId } from "../settingsSections";

export interface SettingsSearchEntry {
  id: string;
  section: SettingsSectionId;
  group: string;
  label: string;
  description?: string;
  keywords?: readonly string[];
  options?: readonly string[];
  advanced?: boolean;
}

export interface SettingsSearchResult extends SettingsSearchEntry {
  shortcut?: string;
  keymap?: { profile: KeyboardProfile; command: string };
}
