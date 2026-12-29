import type { SettingsSearchEntry } from "./settingsSearch.types";
import type { SearchDefinition } from "./catalog/settingsDefinition";
import { APPEARANCE_SETTINGS } from "./catalog/appearanceSettings";
import { APPLICATION_SETTINGS } from "./catalog/applicationSettings";
import { CALENDAR_SETTINGS } from "./catalog/calendarSettings";
import { GENERAL_SETTINGS } from "./catalog/generalSettings";
import { NOTIFICATION_SETTINGS } from "./catalog/notificationSettings";
import { TASK_SETTINGS } from "./catalog/taskSettings";
import { WORKSPACE_SETTINGS } from "./catalog/workspaceSettings";
import { SETTINGS_SEARCH_IDS } from "./settingsSearchIds";

export { SETTINGS_SEARCH_IDS };

export const SETTINGS_SEARCH_DEFINITIONS: readonly SearchDefinition[] = [
  ...GENERAL_SETTINGS,
  ...CALENDAR_SETTINGS,
  ...TASK_SETTINGS,
  ...NOTIFICATION_SETTINGS,
  ...APPEARANCE_SETTINGS,
  ...WORKSPACE_SETTINGS,
  ...APPLICATION_SETTINGS,
];

export const SETTINGS_SEARCH_BY_ID = Object.fromEntries(
  SETTINGS_SEARCH_DEFINITIONS.map((entry) => [entry.id, entry]),
) as Record<(typeof SETTINGS_SEARCH_IDS)[keyof typeof SETTINGS_SEARCH_IDS], SearchDefinition>;

export function getSettingsSearchEntries(availability: {
  updates: boolean;
  launchAtLogin: boolean;
  restoreWindow: boolean;
  appIcon: boolean;
  sidebarMaterial: boolean;
  haptics: boolean;
  configuration: boolean;
  notifications: boolean;
}): SettingsSearchEntry[] {
  return SETTINGS_SEARCH_DEFINITIONS.filter((entry) => {
    if (entry.group === "Updates" && !availability.updates) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.launchAtLogin && !availability.launchAtLogin) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.restoreWindow && !availability.restoreWindow) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.dragHaptics && !availability.haptics) return false;
    if (entry.section === "configuration" && !availability.configuration) return false;
    if (entry.section === "notifications" && !availability.notifications) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.appIcon && !availability.appIcon) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.sidebarMaterial && !availability.sidebarMaterial) {
      return false;
    }
    return true;
  });
}

export function findSettingsDefinition(id: string | undefined): SearchDefinition | undefined {
  return SETTINGS_SEARCH_DEFINITIONS.find((entry) => entry.id === id);
}
