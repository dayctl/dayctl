import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { Switch } from "../../../design-system/components";

export function SettingsAdvancedToggle() {
  const { preferences, update } = usePreferences();

  return (
    <div className="settings-panel__advanced">
      <span aria-hidden="true">Advanced settings</span>
      <Switch
        aria-label="Advanced settings"
        checked={preferences.advancedSettings}
        onCheckedChange={(advancedSettings) => update({ advancedSettings })}
      />
    </div>
  );
}
