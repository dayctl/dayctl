import type { CSSProperties } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { formatClockMinute } from "../../../../shared/formatters";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { EVENT_STYLE_OPTIONS } from "../../utils/settingsOptions";
import { SettingsField } from "../SettingsField";

const SAMPLE_COLOR = "#3b82f6";
const SAMPLE_MINUTE = 9 * 60 + 30;

export function SettingsEventStylePicker() {
  const { preferences, update } = usePreferences();

  return (
    <SettingsField id={SETTINGS_SEARCH_IDS.eventStyle} stacked>
      <div role="radiogroup" aria-label="Event style" className="settings-event-styles">
        {EVENT_STYLE_OPTIONS.map(({ value, label }) => (
          <label key={value} className="settings-choice">
            <input
              type="radio"
              name="eventStyle"
              value={value}
              checked={preferences.eventStyle === value}
              onChange={() => update({ eventStyle: value })}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className="settings-choice__preview settings-event-styles__preview calendar-type"
            >
              <span
                className="ds-event settings-event-styles__event"
                data-event-style={value}
                style={{ "--calendar-color": SAMPLE_COLOR } as CSSProperties}
              >
                <span className="truncate font-medium">Lunch</span>
                <span className="truncate tabular-nums">
                  {formatClockMinute(SAMPLE_MINUTE, preferences.timeFormat)}
                </span>
              </span>
            </span>
            <span className="settings-choice__label">{label}</span>
          </label>
        ))}
      </div>
    </SettingsField>
  );
}
