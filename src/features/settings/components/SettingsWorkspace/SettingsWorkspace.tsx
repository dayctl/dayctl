import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SIDEBAR_POSITION_OPTIONS } from "../../utils/settingsOptions";
import { SettingsSection } from "../SettingsSection";
import { SettingsSegmented } from "../SettingsSegmented";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsWorkspaceLayoutPicker } from "./SettingsWorkspaceLayoutPicker";

const CALENDAR_SWITCHES = [
  "showToolbar",
  "showScheduledTime",
  "showContextPanel",
  "showStatusBar",
] as const;

export function SettingsWorkspace() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="Layout">
        <SettingsWorkspaceLayoutPicker />
      </SettingsSection>

      <SettingsSection title="Sidebar">
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.sidebarPosition}
          value={preferences.sidebarPosition}
          options={SIDEBAR_POSITION_OPTIONS}
          onChange={(sidebarPosition) => update({ sidebarPosition })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.activityIndicators}
          checked={preferences.activityIndicators}
          onCheckedChange={(activityIndicators) => update({ activityIndicators })}
        />
      </SettingsSection>

      <SettingsSection title="Calendar">
        {CALENDAR_SWITCHES.map((key) => (
          <SettingsSwitch
            key={key}
            id={SETTINGS_SEARCH_IDS[key]}
            checked={preferences[key]}
            onCheckedChange={(checked) => update({ [key]: checked })}
          />
        ))}
      </SettingsSection>
    </>
  );
}
