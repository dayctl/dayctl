import { usePreferences } from "../../../app/preferences/PreferencesProvider";

export function useAdvancedSettings(): boolean {
  return usePreferences().preferences.advancedSettings;
}
