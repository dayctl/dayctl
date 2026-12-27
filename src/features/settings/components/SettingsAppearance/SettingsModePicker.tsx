import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { APPEARANCE_OPTIONS } from "../../utils/settingsOptions";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SettingsThemePreview } from "./SettingsThemePreview";

export function SettingsModePicker() {
  const { preferences, update } = usePreferences();
  const light = <SettingsThemePreview themeId={preferences.theme} mode="light" />;
  const dark = <SettingsThemePreview themeId={preferences.darkTheme} mode="dark" />;

  return (
    <div
      id={SETTINGS_SEARCH_IDS.colorMode}
      role="radiogroup"
      aria-label="Color mode"
      className="settings-modes"
    >
      {APPEARANCE_OPTIONS.map(({ value, label }) => (
        <label key={value} className="settings-choice">
          <input
            type="radio"
            name="appearance"
            value={value}
            checked={preferences.appearance === value}
            onChange={() => update({ appearance: value })}
            className="sr-only"
          />
          <span className="settings-choice__preview">
            {value !== "dark" && light}
            {value === "dark" && dark}
            {value === "system" && <span className="settings-modes__split">{dark}</span>}
          </span>
          <span className="settings-choice__label">{label}</span>
        </label>
      ))}
    </div>
  );
}
