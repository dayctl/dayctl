import { useState } from "react";

import { getStartupView } from "../../../app/preferences/preferences";
import type { Preferences } from "../../../app/preferences/preferenceDefaults";
import { loadSessionDate } from "../../../app/session/session";
import { useSessionDate } from "../../../app/session/useSessionDate";
import { getDateKey } from "../../../shared/calendarDate";
import { useCalendarNavigation } from "./useCalendarNavigation";

export function useCalendarSessionNavigation(preferences: Preferences) {
  const [sessionDate] = useState(() => (preferences.restoreSession ? loadSessionDate() : null));
  const navigation = useCalendarNavigation(getStartupView(preferences), sessionDate);
  useSessionDate(getDateKey(navigation.selectedDate), preferences.restoreSession);

  return navigation;
}
