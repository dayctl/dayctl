import type { CSSProperties } from "react";
import { ChevronRight } from "lucide-react";

import { resolveAccent } from "../../../../app/preferences/accent";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { findTheme, THEMES } from "../../../../design-system/themes/themes";
import type { ThemeMode } from "../../../../design-system/themes/themes";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { findSettingsDefinition } from "../../search/settingsSearchCatalog";
import { SettingsThemePreview } from "./SettingsThemePreview";

const TARGETS = {
  light: { id: SETTINGS_SEARCH_IDS.theme, key: "theme", label: "Light theme" },
  dark: { id: SETTINGS_SEARCH_IDS.darkTheme, key: "darkTheme", label: "Dark theme" },
} as const;

export function SettingsThemePicker({ mode }: { mode: ThemeMode }) {
  const { preferences, update, system } = usePreferences();
  const { id, key, label } = TARGETS[mode];
  const accent = resolveAccent(preferences.accent, preferences[key], system);

  return (
    <details id={id} className="settings-theme-picker">
      <summary className="settings-field">
        <span className="settings-field__text">
          <span className="settings-field__label">{label}</span>
          <span className="settings-field__description">
            {findSettingsDefinition(id)?.description}
          </span>
        </span>
        <span className="settings-theme-picker__value">
          <span
            aria-hidden="true"
            data-theme-family={preferences[key]}
            data-theme={mode}
            className="settings-theme-picker__swatch"
            style={accent ? ({ "--accent": accent } as CSSProperties) : undefined}
          />
          {findTheme(preferences[key])?.label}
          <ChevronRight className="size-icon-sm shrink-0" aria-hidden="true" />
        </span>
      </summary>
      <div role="radiogroup" aria-label={label} className="settings-themes">
        {THEMES.map((theme) => (
          <label key={theme.id} className="settings-choice">
            <input
              type="radio"
              name={key}
              value={theme.id}
              checked={theme.id === preferences[key]}
              onChange={() => update({ [key]: theme.id })}
              className="sr-only"
            />
            <span className="settings-choice__preview">
              <SettingsThemePreview themeId={theme.id} mode={mode} />
            </span>
            <span className="settings-choice__label">{theme.label}</span>
          </label>
        ))}
      </div>
    </details>
  );
}
