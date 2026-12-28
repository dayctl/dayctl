import { CALENDAR_FONT_SIZES } from "../../../../app/preferences/preferenceOptions";
import { INTERFACE_FONT_SIZES } from "../../../../app/preferences/preferenceOptions";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import {
  CALENDAR_FONT_SIZE_OPTIONS,
  FONT_OPTIONS,
  INTERFACE_FONT_SIZE_OPTIONS,
  parseSize,
} from "../../utils/settingsOptions";
import { SettingsSelect } from "../SettingsSelect";

export function SettingsTypography() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSelect
        id={SETTINGS_SEARCH_IDS.fontFamily}
        value={preferences.font}
        options={FONT_OPTIONS}
        onChange={(font) => update({ font })}
      />
      <SettingsSelect
        id={SETTINGS_SEARCH_IDS.fontSize}
        value={String(preferences.fontSize)}
        options={INTERFACE_FONT_SIZE_OPTIONS}
        onChange={(value) =>
          update({ fontSize: parseSize(INTERFACE_FONT_SIZES, value, preferences.fontSize) })
        }
      />
      <SettingsSelect
        id={SETTINGS_SEARCH_IDS.calendarFont}
        value={preferences.calendarFont}
        options={FONT_OPTIONS}
        onChange={(calendarFont) => update({ calendarFont })}
      />
      <SettingsSelect
        id={SETTINGS_SEARCH_IDS.calendarFontSize}
        value={String(preferences.calendarFontSize)}
        options={CALENDAR_FONT_SIZE_OPTIONS}
        onChange={(value) =>
          update({
            calendarFontSize: parseSize(CALENDAR_FONT_SIZES, value, preferences.calendarFontSize),
          })
        }
      />
    </>
  );
}
