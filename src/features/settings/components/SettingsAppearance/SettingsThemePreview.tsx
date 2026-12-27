import type { CSSProperties } from "react";

import { resolveAccent } from "../../../../app/preferences/accent";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { ThemeMode } from "../../../../design-system/themes/themes";

const DAYS = [0, 1, 2, 3, 4];
const TODAY = 2;
const CALENDARS = ["#3b82f6", "#a855f7", "#10b981"];
const EVENTS = [
  { day: 0, top: 12, height: 26, color: 0 },
  { day: 0, top: 58, height: 18, color: 1 },
  { day: 1, top: 30, height: 38, color: 1 },
  { day: 2, top: 14, height: 20, color: 2 },
  { day: 2, top: 48, height: 32, color: 0 },
  { day: 3, top: 24, height: 24, color: 0 },
  { day: 4, top: 10, height: 34, color: 2 },
  { day: 4, top: 60, height: 20, color: 1 },
];

export function SettingsThemePreview({ themeId, mode }: { themeId: string; mode: ThemeMode }) {
  const { preferences, system } = usePreferences();
  const accent = resolveAccent(preferences.accent, themeId, system);

  return (
    <span
      aria-hidden="true"
      data-theme-family={themeId}
      data-theme={mode}
      className="settings-preview"
      style={accent ? ({ "--accent": accent } as CSSProperties) : undefined}
    >
      <span className="settings-preview__sidebar">
        <span className="settings-preview__title" />
        <span className="settings-preview__today" />
        {CALENDARS.map((color) => (
          <span key={color} className="settings-preview__calendar">
            <span style={{ backgroundColor: color }} />
          </span>
        ))}
      </span>
      <span className="settings-preview__days">
        {DAYS.map((day) => (
          <span key={day} className="settings-preview__day" data-today={day === TODAY || undefined}>
            <span className="settings-preview__date" data-today={day === TODAY || undefined} />
            {EVENTS.filter((event) => event.day === day).map(({ top, height, color }) => (
              <span
                key={top}
                className="ds-event settings-preview__event"
                style={
                  {
                    "--calendar-color": CALENDARS[color],
                    top: `${top}%`,
                    height: `${height}%`,
                  } as CSSProperties
                }
              >
                <span className="settings-preview__text" />
              </span>
            ))}
            {day === TODAY && <span className="settings-preview__now" />}
          </span>
        ))}
      </span>
    </span>
  );
}
