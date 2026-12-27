import { tauriConfigurationFile } from "../../../platform/tauri/configurationFile";
import { tauriReminders } from "../../../platform/tauri/reminders";
import { SETTINGS_SECTIONS } from "../settingsSections";
import type { SettingsSectionDefinition } from "../settingsSections";
import { useAdvancedSettings } from "./useAdvancedSettings";

export function useSettingsSections(): readonly SettingsSectionDefinition[] {
  const advanced = useAdvancedSettings();

  return SETTINGS_SECTIONS.filter(
    (section) =>
      (advanced || !section.advanced) &&
      (section.id !== "configuration" || tauriConfigurationFile.supported()) &&
      (section.id !== "notifications" || tauriReminders.supported()),
  );
}
