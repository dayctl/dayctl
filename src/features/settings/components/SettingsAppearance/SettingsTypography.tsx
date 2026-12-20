import { CALENDAR_FONT_SIZES, INTERFACE_FONT_SIZES } from "../../../../app/preferences/preferences";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";
import type { SettingsSearchId } from "../../search/settingsSearchIds";
import {
  CALENDAR_FONT_SIZE_OPTIONS,
  FONT_OPTIONS,
  INTERFACE_FONT_SIZE_OPTIONS,
  parseSize,
} from "../../utils/settingsOptions";
import { SettingsSelect } from "../SettingsSelect";

export function SettingsTypography() {
  const { preferences, update } = usePreferences();
  const field = (id: SettingsSearchId) => ({ id, label: SETTINGS_SEARCH_BY_ID[id].label });

  return (
    <>
      <SettingsSelect
        {...field(SETTINGS_SEARCH_IDS.fontFamily)}
        value={preferences.font}
        options={FONT_OPTIONS}
        onChange={(font) => update({ font })}
      />
      <SettingsSelect
        {...field(SETTINGS_SEARCH_IDS.fontSize)}
        value={String(preferences.fontSize)}
        options={INTERFACE_FONT_SIZE_OPTIONS}
        onChange={(value) =>
          update({ fontSize: parseSize(INTERFACE_FONT_SIZES, value, preferences.fontSize) })
        }
      />
      <SettingsSelect
        {...field(SETTINGS_SEARCH_IDS.calendarFont)}
        value={preferences.calendarFont}
        options={FONT_OPTIONS}
        onChange={(calendarFont) => update({ calendarFont })}
      />
      <SettingsSelect
        {...field(SETTINGS_SEARCH_IDS.calendarFontSize)}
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
