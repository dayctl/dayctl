import { completePreferences } from "../preferences/preferenceParsing";
import { THEME_ACCENT } from "../preferences/preferenceOptions";
import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import type { Preferences } from "../preferences/preferenceDefaults";

const DEMO_PREFERENCES: Preferences = {
  ...DEFAULT_PREFERENCES,
  accent: THEME_ACCENT,
  vimEnabled: true,
  showCursor: true,
  showStatusBar: true,
  showWhatsNew: false,
  dimPastEvents: false,
  visibleHours: { fullDay: false, startHour: 7, endHour: 22 },
};

export function readDemoPreferences(search: string): Preferences {
  return completePreferences(
    { ...DEMO_PREFERENCES, ...Object.fromEntries(new URLSearchParams(search)) },
    DEMO_PREFERENCES,
  );
}
