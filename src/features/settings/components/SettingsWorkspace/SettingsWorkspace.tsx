import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";
import { SettingsSection } from "../SettingsSection";
import { SettingsSwitch } from "../SettingsSwitch";

const SECTIONS = [
  { title: "Sidebar", switches: ["activityIndicators"] },
  { title: "Toolbar", switches: ["showScheduledTime"] },
  { title: "Calendar", switches: ["showCursor"] },
  { title: "Status bar", switches: ["showStatusBar", "shortcutHints"] },
] as const;

export function SettingsWorkspace() {
  const { preferences, update } = usePreferences();

  return SECTIONS.map(({ title, switches }) => (
    <SettingsSection key={title} title={title}>
      {switches.map((key) => {
        const { label, description } = SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS[key]];

        return (
          <SettingsSwitch
            key={key}
            id={SETTINGS_SEARCH_IDS[key]}
            label={label}
            description={description}
            checked={preferences[key]}
            onCheckedChange={(checked) => update({ [key]: checked })}
          />
        );
      })}
    </SettingsSection>
  ));
}
