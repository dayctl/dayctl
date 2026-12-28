import blackIcon from "../../../../../src-tauri/icons/app/black.png";
import whiteIcon from "../../../../../src-tauri/icons/app/white.png";
import yellowIcon from "../../../../../src-tauri/icons/app/yellow.png";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { AppIcon } from "../../../../app/preferences/preferenceOptions";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { APP_ICON_OPTIONS } from "../../utils/settingsOptions";
import { SettingsField } from "../SettingsField";

const IMAGES: Readonly<Record<AppIcon, string>> = {
  yellow: yellowIcon,
  black: blackIcon,
  white: whiteIcon,
};

export function SettingsAppIconPicker() {
  const { preferences, update } = usePreferences();

  return (
    <SettingsField id={SETTINGS_SEARCH_IDS.appIcon} stacked>
      <div role="radiogroup" aria-label="App icon" className="settings-app-icons">
        {APP_ICON_OPTIONS.map(({ value, label }) => (
          <label key={value} className="settings-choice">
            <input
              type="radio"
              name="appIcon"
              value={value}
              checked={preferences.appIcon === value}
              onChange={() => update({ appIcon: value })}
              className="sr-only"
            />
            <span className="settings-choice__preview settings-app-icons__preview">
              <img src={IMAGES[value]} alt="" width={64} height={64} />
            </span>
            <span className="settings-choice__label">{label}</span>
          </label>
        ))}
      </div>
    </SettingsField>
  );
}
