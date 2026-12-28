import type { CalendarView } from "../../features/calendar/calendar.types";
import { SIDEBAR_STORAGE_KEY } from "../layouts/sidebarLayout";
import { LEGACY_PREFERENCES_VERSION, PREFERENCES_VERSION } from "./preferenceDefaults";
import type { Preferences } from "./preferenceDefaults";
import { parsePreferences } from "./preferenceParsing";

export const PREFERENCES_STORAGE_KEY = "dayctl.preferences.v1";
export { PREFERENCES_VERSION };

export function readStoredPreferences(): unknown {
  try {
    const stored = localStorage.getItem(PREFERENCES_STORAGE_KEY);

    if (stored) return JSON.parse(stored);

    return localStorage.getItem(SIDEBAR_STORAGE_KEY)
      ? { version: LEGACY_PREFERENCES_VERSION }
      : null;
  } catch {
    return null;
  }
}

export function hasLegacyPreferences(stored: unknown): boolean {
  return (
    typeof stored === "object" &&
    stored !== null &&
    "version" in stored &&
    stored.version === LEGACY_PREFERENCES_VERSION
  );
}

export function loadPreferences(): Preferences {
  const stored = readStoredPreferences();

  if (stored === null) storePreferences({});

  return parsePreferences(stored);
}

export function savePreferences(preferences: Preferences): void {
  storePreferences(preferences);
}

function storePreferences(preferences: Partial<Preferences>): void {
  try {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        version: PREFERENCES_VERSION,
        ...preferences,
      }),
    );
  } catch {
    return;
  }
}

export function getStartupView(preferences: Preferences): CalendarView {
  return preferences.startupView === "last" ? preferences.lastView : preferences.startupView;
}
