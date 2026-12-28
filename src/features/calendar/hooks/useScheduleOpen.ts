import { useState } from "react";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { useStableCallback } from "../../../shared/useStableCallback";

export function useScheduleOpen(compact: boolean) {
  const { preferences, update } = usePreferences();
  const [compactScheduleOpen, setCompactScheduleOpen] = useState(false);
  const scheduleOpen = compact ? compactScheduleOpen : preferences.showContextPanel;
  const setScheduleOpen = useStableCallback((value: boolean | ((open: boolean) => boolean)) => {
    const next = typeof value === "function" ? value(scheduleOpen) : value;

    if (compact) {
      setCompactScheduleOpen(next);
    } else {
      update({ showContextPanel: next });
    }
  });

  return [scheduleOpen, setScheduleOpen] as const;
}
