import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SettingsSection } from "../SettingsSection";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import {
  CALENDAR_ZOOM_OPTIONS,
  DURATION_OPTIONS,
  FIRST_DAY_OPTIONS,
  REPEATING_DRAG_OPTIONS,
  STARTUP_VIEW_OPTIONS,
  parseDuration,
  parseStartupView,
} from "../../utils/settingsOptions";
import { SettingsCalendarDefault } from "./SettingsCalendarDefault";
import { SettingsCalendarVisibleHours } from "./SettingsCalendarVisibleHours";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsCalendar() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="Defaults">
        <SettingsCalendarDefault />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.startupView}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.startupView].label}
          value={String(preferences.startupView)}
          options={STARTUP_VIEW_OPTIONS}
          onChange={(value) => update({ startupView: parseStartupView(value) })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.firstDay}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.firstDay].label}
          accessibleLabel="First day of week"
          value={preferences.firstDayOfWeek}
          options={FIRST_DAY_OPTIONS}
          onChange={(firstDayOfWeek) => update({ firstDayOfWeek })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.eventDuration}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.eventDuration].label}
          accessibleLabel="Default event duration"
          value={String(preferences.eventDuration)}
          options={DURATION_OPTIONS}
          onChange={(value) => update({ eventDuration: parseDuration(value) })}
        />
      </SettingsSection>
      <SettingsSection title="Display">
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.weekNumbers}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.weekNumbers].label}
          accessibleLabel="Show ISO week numbers"
          checked={preferences.showWeekNumbers}
          onCheckedChange={(showWeekNumbers) => update({ showWeekNumbers })}
        />
        <SettingsCalendarVisibleHours />
      </SettingsSection>
      <SettingsSection title="Navigation">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.pinchGesture}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.pinchGesture].label}
          description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.pinchGesture].description}
          value={preferences.calendarZoomMode}
          options={CALENDAR_ZOOM_OPTIONS}
          onChange={(calendarZoomMode) => update({ calendarZoomMode })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.snapToPeriod}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.snapToPeriod].label}
          description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.snapToPeriod].description}
          checked={preferences.calendarScrollSnap}
          onCheckedChange={(calendarScrollSnap) => update({ calendarScrollSnap })}
        />
      </SettingsSection>
      <SettingsSection title="Repeating events">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.repeatingDrag}
          label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.repeatingDrag].label}
          description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.repeatingDrag].description}
          value={preferences.repeatingDrag}
          options={REPEATING_DRAG_OPTIONS}
          onChange={(repeatingDrag) => update({ repeatingDrag })}
        />
      </SettingsSection>
    </>
  );
}
