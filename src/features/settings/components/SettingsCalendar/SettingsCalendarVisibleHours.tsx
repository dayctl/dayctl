import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { SelectItem } from "../../../../design-system/components/Select/Select";
import { formatClockMinute } from "../../../../shared/formatters";
import type { TimeFormat } from "../../../../app/preferences/preferences";

import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

function getHourOptions(min: number, max: number, timeFormat: TimeFormat): SelectItem<string>[] {
  return Array.from({ length: max - min + 1 }, (_, index) => {
    const hour = min + index;

    return {
      value: String(hour),
      label:
        hour === 24
          ? timeFormat === "24h"
            ? "24:00"
            : "12:00 AM (+1)"
          : formatClockMinute(hour * 60, timeFormat),
    };
  });
}

export function SettingsCalendarVisibleHours() {
  const { preferences, update } = usePreferences();
  const { visibleHours, timeFormat } = preferences;

  const startOptions = getHourOptions(0, visibleHours.endHour - 1, timeFormat);

  const endOptions = getHourOptions(visibleHours.startHour + 1, 24, timeFormat);

  return (
    <>
      <SettingsSwitch
        id={SETTINGS_SEARCH_IDS.fullDay}
        label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.fullDay].label}
        checked={visibleHours.fullDay}
        onCheckedChange={(fullDay) => update({ visibleHours: { ...visibleHours, fullDay } })}
      />

      {!visibleHours.fullDay && (
        <>
          <SettingsSelect
            id={SETTINGS_SEARCH_IDS.visibleFrom}
            label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.visibleFrom].label}
            accessibleLabel="Visible hours from"
            value={String(visibleHours.startHour)}
            options={startOptions}
            onChange={(value) =>
              update({ visibleHours: { ...visibleHours, startHour: Number(value) } })
            }
          />

          <SettingsSelect
            id={SETTINGS_SEARCH_IDS.visibleUntil}
            label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.visibleUntil].label}
            accessibleLabel="Visible hours until"
            value={String(visibleHours.endHour)}
            options={endOptions}
            onChange={(value) =>
              update({ visibleHours: { ...visibleHours, endHour: Number(value) } })
            }
          />
        </>
      )}
    </>
  );
}
