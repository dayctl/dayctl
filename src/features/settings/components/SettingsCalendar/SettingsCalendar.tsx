import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { SNAP_INTERVALS } from "../../../../app/preferences/preferenceOptions";
import { tauriHaptics } from "../../../../platform/tauri/haptics";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import {
  CALENDAR_ZOOM_OPTIONS,
  DRAG_SENSITIVITY_OPTIONS,
  DURATION_OPTIONS,
  FIRST_DAY_OPTIONS,
  REPEATING_DRAG_OPTIONS,
  SNAP_INTERVAL_OPTIONS,
  STARTUP_VIEW_OPTIONS,
  parseDuration,
  parseSize,
  parseStartupView,
} from "../../utils/settingsOptions";
import { SettingsSection } from "../SettingsSection";
import { SettingsSegmented } from "../SettingsSegmented";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsCalendarDefault } from "./SettingsCalendarDefault";
import { SettingsCalendarVisibleHours } from "./SettingsCalendarVisibleHours";

export function SettingsCalendar() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="New events">
        <SettingsCalendarDefault />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.eventDuration}
          accessibleLabel="Default event duration"
          value={String(preferences.eventDuration)}
          options={DURATION_OPTIONS}
          onChange={(value) => update({ eventDuration: parseDuration(value) })}
        />
      </SettingsSection>
      <SettingsSection title="View">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.startupView}
          value={String(preferences.startupView)}
          options={STARTUP_VIEW_OPTIONS}
          onChange={(value) => update({ startupView: parseStartupView(value) })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.firstDay}
          accessibleLabel="First day of week"
          value={preferences.firstDayOfWeek}
          options={FIRST_DAY_OPTIONS}
          onChange={(firstDayOfWeek) => update({ firstDayOfWeek })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.weekNumbers}
          accessibleLabel="Show ISO week numbers"
          checked={preferences.showWeekNumbers}
          onCheckedChange={(showWeekNumbers) => update({ showWeekNumbers })}
        />
        <SettingsCalendarVisibleHours />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.showGridLines}
          checked={preferences.showGridLines}
          onCheckedChange={(showGridLines) => update({ showGridLines })}
        />
      </SettingsSection>
      <SettingsSection title="Scrolling" advanced>
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.pinchGesture}
          value={preferences.calendarZoomMode}
          options={CALENDAR_ZOOM_OPTIONS}
          onChange={(calendarZoomMode) => update({ calendarZoomMode })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.snapToPeriod}
          checked={preferences.calendarScrollSnap}
          onCheckedChange={(calendarScrollSnap) => update({ calendarScrollSnap })}
        />
      </SettingsSection>
      <SettingsSection title="Moving events" advanced>
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.repeatingDrag}
          value={preferences.repeatingDrag}
          options={REPEATING_DRAG_OPTIONS}
          onChange={(repeatingDrag) => update({ repeatingDrag })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.snapInterval}
          value={String(preferences.snapInterval)}
          options={SNAP_INTERVAL_OPTIONS}
          onChange={(value) => update({ snapInterval: parseSize(SNAP_INTERVALS, value, 15) })}
        />
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.dragSensitivity}
          value={preferences.dragSensitivity}
          options={DRAG_SENSITIVITY_OPTIONS}
          onChange={(dragSensitivity) => update({ dragSensitivity })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.longPressDrag}
          checked={preferences.longPressDrag}
          onCheckedChange={(longPressDrag) => update({ longPressDrag })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.dragTilt}
          checked={preferences.dragTilt}
          onCheckedChange={(dragTilt) => update({ dragTilt })}
        />
        {tauriHaptics.supported() && (
          <SettingsSwitch
            id={SETTINGS_SEARCH_IDS.dragHaptics}
            checked={preferences.dragHaptics}
            onCheckedChange={(dragHaptics) => update({ dragHaptics })}
          />
        )}
      </SettingsSection>
    </>
  );
}
