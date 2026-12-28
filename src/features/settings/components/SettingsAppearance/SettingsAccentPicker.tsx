import type { CSSProperties } from "react";

import {
  chooseAccentSource,
  getSystemAccent,
  resolveAccentSource,
} from "../../../../app/preferences/accent";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { THEME_ACCENT } from "../../../../app/preferences/preferenceOptions";
import { SYSTEM_ACCENT } from "../../../../app/preferences/preferenceOptions";
import { useActiveTheme, useDarkMode } from "../../../../app/preferences/useActiveTheme";
import { DEFAULT_THEME_ID, findTheme } from "../../../../design-system/themes/themes";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { ACCENT_OPTIONS } from "../../utils/settingsOptions";
import { SettingsField } from "../SettingsField";

export function SettingsAccentPicker() {
  const { preferences, update, system } = usePreferences();
  const theme = useActiveTheme(preferences);
  const mode = useDarkMode(preferences) ? "dark" : "light";
  const source = resolveAccentSource(preferences.accent, theme);
  const themeAccent = findTheme(theme)?.[mode].accent ?? "";
  const custom =
    source.startsWith("#") && !ACCENT_OPTIONS.some((option) => option.value === source);
  const options = [
    { value: SYSTEM_ACCENT, label: "System", color: getSystemAccent(system), named: true },
    ...(theme !== DEFAULT_THEME_ID || source === THEME_ACCENT
      ? [{ value: THEME_ACCENT, label: "Theme", color: themeAccent, named: true }]
      : []),
    ...ACCENT_OPTIONS.map((option) => ({ ...option, color: option.value, named: false })),
    ...(custom ? [{ value: source, label: "Custom", color: source, named: true }] : []),
  ];

  return (
    <>
      <SettingsField id={SETTINGS_SEARCH_IDS.accent} wide>
        <div role="radiogroup" aria-label="Accent color" className="settings-accents">
          {options.map(({ value, label, color, named }) => (
            <label
              key={value}
              className="settings-accent"
              data-named={named || undefined}
              title={named ? undefined : label}
            >
              <input
                type="radio"
                name="accent"
                value={value}
                checked={source === value}
                onChange={() => update({ accent: chooseAccentSource(value, theme) })}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className="settings-accent__swatch"
                style={{ "--swatch": color } as CSSProperties}
              />
              <span className={named ? "settings-accent__label" : "sr-only"}>{label}</span>
            </label>
          ))}
        </div>
      </SettingsField>
      <SettingsField id={SETTINGS_SEARCH_IDS.customAccent}>
        <input
          type="color"
          aria-label="Custom accent color"
          value={source.startsWith("#") ? source : getSystemAccent(system)}
          onChange={(event) => update({ accent: event.target.value.toLowerCase() })}
          className="settings-accent__input"
        />
      </SettingsField>
    </>
  );
}
