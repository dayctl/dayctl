import type { CSSProperties } from "react";

import {
  LAYOUT_PRESET_DEFINITIONS,
  layoutPresetMatching,
} from "../../../../app/layouts/layoutPresets";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SettingsField } from "../SettingsField";

const PREVIEW_WINDOW_WIDTH = 1100;
const DAYS = [0, 1, 2, 3, 4];

export function SettingsWorkspaceLayoutPicker() {
  const { preferences, update } = usePreferences();
  const selected = layoutPresetMatching(preferences);

  return (
    <SettingsField
      id={SETTINGS_SEARCH_IDS.layoutPreset}
      label=""
      stacked
      description={
        selected
          ? LAYOUT_PRESET_DEFINITIONS.find(({ id }) => id === selected)?.description
          : "Custom. Choose a layout to start again from its arrangement."
      }
    >
      <div role="radiogroup" aria-label="Layout" className="settings-layouts">
        {LAYOUT_PRESET_DEFINITIONS.map(
          ({ id, label, sidebarCollapsed, sidebarWidth, preferences: preset }) => (
            <label key={id} className="settings-choice">
              <input
                type="radio"
                name="layoutPreset"
                value={id}
                checked={selected === id}
                onChange={() => update({ layoutPreset: id })}
                className="sr-only"
              />
              <span className="settings-choice__preview">
                <span
                  aria-hidden="true"
                  className="settings-layout"
                  data-density={preset.density}
                  style={
                    {
                      "--layout-sidebar": sidebarCollapsed
                        ? "0%"
                        : `${(sidebarWidth / PREVIEW_WINDOW_WIDTH) * 100}%`,
                    } as CSSProperties
                  }
                >
                  <span className="settings-layout__sidebar" />
                  <span className="settings-layout__main">
                    {preset.showToolbar && <span className="settings-layout__toolbar" />}
                    <span className="settings-layout__days" data-event-style={preset.eventStyle}>
                      {DAYS.map((day) => (
                        <span key={day} className="settings-layout__day" />
                      ))}
                    </span>
                    {preset.showStatusBar && <span className="settings-layout__status" />}
                  </span>
                </span>
              </span>
              <span className="settings-choice__label">{label}</span>
            </label>
          ),
        )}
      </div>
    </SettingsField>
  );
}
