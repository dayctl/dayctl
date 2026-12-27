import { tauriConfigurationFile } from "../../../platform/tauri/configurationFile";
import { SETTINGS_SECTIONS } from "../settingsSections";
import type { SettingsSectionDefinition } from "../settingsSections";
import { useAdvancedSettings } from "./useAdvancedSettings";

export function useSettingsSections(): readonly SettingsSectionDefinition[] {
  const advanced = useAdvancedSettings();

  return SETTINGS_SECTIONS.filter(
    (section) =>
      (advanced || !section.advanced) &&
      (section.id !== "configuration" || tauriConfigurationFile.supported()),
  );
}
