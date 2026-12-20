import {
  DATE_FORMAT_OPTIONS,
  TIME_FORMAT_OPTIONS,
  APPEARANCE_OPTIONS,
  CALENDAR_FONT_SIZE_OPTIONS,
  FONT_OPTIONS,
  INTERFACE_FONT_SIZE_OPTIONS,
  CALENDAR_ZOOM_OPTIONS,
  DURATION_OPTIONS,
  FIRST_DAY_OPTIONS,
  STARTUP_VIEW_OPTIONS,
} from "../utils/settingsOptions";
import { THEMES } from "../../../design-system/themes/themes";
import type { SettingsSearchEntry } from "./settingsSearch.types";
import type { SettingsSectionId } from "../settingsSections";
import { SETTINGS_SEARCH_IDS } from "./settingsSearchIds";

export { SETTINGS_SEARCH_IDS };

type SearchDefinition = Omit<SettingsSearchEntry, "section"> & { section: SettingsSectionId };

function definition(
  id: string,
  section: SettingsSectionId,
  group: string,
  label: string,
  details: Pick<SearchDefinition, "description" | "keywords" | "options"> = {},
): SearchDefinition {
  return { id, section, group, label, ...details };
}

export const SETTINGS_SEARCH_DEFINITIONS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.launchAtLogin, "general", "Application", "Launch at login", {
    description: "Start dayctl when you sign in.",
    keywords: ["startup", "open at login"],
  }),
  definition(SETTINGS_SEARCH_IDS.restoreSession, "general", "Application", "Restore last session", {
    description: "Resume with the last selected date.",
    keywords: ["remember", "last date"],
  }),
  definition(SETTINGS_SEARCH_IDS.dateFormat, "general", "Regional formats", "Date format", {
    options: DATE_FORMAT_OPTIONS.map(({ label }) => label),
    keywords: ["regional", "dates"],
  }),
  definition(SETTINGS_SEARCH_IDS.timeFormat, "general", "Regional formats", "Time format", {
    options: TIME_FORMAT_OPTIONS.map(({ label }) => label),
    keywords: ["12-hour", "24-hour", "clock"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.restoreWindow,
    "general",
    "Window",
    "Restore window size and position",
    {
      description: "Remember the window between launches.",
      keywords: ["window restoration", "geometry"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.colorMode, "appearance", "General", "Color mode", {
    options: APPEARANCE_OPTIONS.map(({ label }) => label),
    keywords: ["light", "dark", "system default"],
  }),
  definition(SETTINGS_SEARCH_IDS.theme, "appearance", "Theme", "Theme", {
    description: "Choose the color palette for the interface.",
    options: [...new Set(THEMES.flatMap(({ label, names }) => [label, names.light, names.dark]))],
    keywords: ["palette", "colors", "color scheme"],
  }),
  definition(SETTINGS_SEARCH_IDS.fontFamily, "appearance", "Typography", "Interface font", {
    options: FONT_OPTIONS.map(({ label }) => label),
    keywords: ["font family", "typeface", "system default", "jetbrains mono"],
  }),
  definition(SETTINGS_SEARCH_IDS.fontSize, "appearance", "Typography", "Interface font size", {
    options: INTERFACE_FONT_SIZE_OPTIONS.map(({ label }) => label),
    keywords: ["text size", "scale"],
  }),
  definition(SETTINGS_SEARCH_IDS.calendarFont, "appearance", "Typography", "Calendar font", {
    options: FONT_OPTIONS.map(({ label }) => label),
    keywords: ["font family", "typeface", "grid", "events"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.calendarFontSize,
    "appearance",
    "Typography",
    "Calendar font size",
    {
      options: CALENDAR_FONT_SIZE_OPTIONS.map(({ label }) => label),
      keywords: ["text size", "event text", "time labels"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.activityIndicators,
    "workspace",
    "Sidebar",
    "Activity indicators",
    { keywords: ["dots", "mini calendar", "events"] },
  ),
  definition(SETTINGS_SEARCH_IDS.animations, "appearance", "Motion", "Animations", {
    description: "Animate interface transitions and interactions.",
    keywords: ["motion", "transitions", "animation", "reduce motion"],
  }),
  definition(SETTINGS_SEARCH_IDS.defaultCalendar, "calendar", "Defaults", "Default calendar", {
    keywords: ["events", "new event"],
  }),
  definition(SETTINGS_SEARCH_IDS.startupView, "calendar", "Defaults", "Startup view", {
    options: STARTUP_VIEW_OPTIONS.map(({ label }) => label),
    keywords: ["day", "week", "month"],
  }),
  definition(SETTINGS_SEARCH_IDS.firstDay, "calendar", "Defaults", "Week starts on", {
    options: FIRST_DAY_OPTIONS.map(({ label }) => label),
    keywords: ["first day of week"],
  }),
  definition(SETTINGS_SEARCH_IDS.eventDuration, "calendar", "Defaults", "Event duration", {
    options: DURATION_OPTIONS.map(({ label }) => label),
    keywords: ["default event length"],
  }),
  definition(SETTINGS_SEARCH_IDS.weekNumbers, "calendar", "Display", "Week numbers", {
    keywords: ["ISO week", "week number"],
  }),
  definition(SETTINGS_SEARCH_IDS.fullDay, "calendar", "Display", "Show full day", {
    keywords: ["visible hours"],
  }),
  definition(SETTINGS_SEARCH_IDS.visibleFrom, "calendar", "Display", "From", {
    keywords: ["visible hours", "start time"],
  }),
  definition(SETTINGS_SEARCH_IDS.visibleUntil, "calendar", "Display", "Until", {
    keywords: ["visible hours", "end time"],
  }),
  definition(SETTINGS_SEARCH_IDS.pinchGesture, "calendar", "Navigation", "Pinch gesture", {
    description: "Choose how pinching changes the calendar.",
    options: CALENDAR_ZOOM_OPTIONS.map(({ label }) => label),
    keywords: ["zoom", "semantic zoom", "time grid"],
  }),
  definition(SETTINGS_SEARCH_IDS.snapToPeriod, "calendar", "Navigation", "Snap to period", {
    description: "Align the calendar to a full period after scrolling.",
    keywords: ["scroll", "snapping"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.repeatingDrag,
    "calendar",
    "Repeating events",
    "When moving or resizing repeating events",
    {
      description: "Apply a drag to one event without asking. The series never changes unasked.",
      options: ["Ask every time", "Change this event only"],
      keywords: ["recurring", "drag", "resize", "scope"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.keymap, "keyboard", "Keyboard", "Keymap", {
    description: "Standard or Vim.",
    options: ["Standard", "Vim"],
    keywords: ["keyboard navigation", "modal", "profile", "vim mode"],
  }),
  definition(SETTINGS_SEARCH_IDS.showScheduledTime, "workspace", "Toolbar", "Scheduled time", {
    description: "Show the hours booked in the visible days.",
    keywords: ["workload", "toolbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.showCursor, "workspace", "Calendar", "Keyboard cursor", {
    description: "Highlight the day and time that keys act on.",
    keywords: ["cursor visibility"],
  }),
  definition(SETTINGS_SEARCH_IDS.showStatusBar, "workspace", "Status bar", "Status bar", {
    description: "Keyboard mode and hints. The command line still opens.",
    keywords: ["footer", "hide"],
  }),
  definition(SETTINGS_SEARCH_IDS.shortcutHints, "workspace", "Status bar", "Shortcut hints", {
    description: "Show shortcuts in the status bar and tooltips.",
    keywords: ["tooltips", "status bar"],
  }),
  definition(SETTINGS_SEARCH_IDS.automaticPatches, "about", "Updates", "Automatic patches", {
    description: "Download patch updates automatically.",
    keywords: ["automatic patch updates"],
  }),
  definition(SETTINGS_SEARCH_IDS.releaseChannel, "about", "Updates", "Release channel", {
    keywords: ["stable"],
  }),
  definition(SETTINGS_SEARCH_IDS.checkUpdates, "about", "Updates", "Check for updates", {
    keywords: ["update"],
  }),
  definition(SETTINGS_SEARCH_IDS.accounts, "accounts", "Accounts", "Calendar accounts", {
    keywords: ["connect", "Google", "CalDAV", "synchronization"],
  }),
  definition(SETTINGS_SEARCH_IDS.changelog, "about", "About", "Changelog", {
    keywords: ["release notes", "what's new"],
  }),
  definition(SETTINGS_SEARCH_IDS.repository, "about", "About", "GitHub repository", {
    keywords: ["source code", "project"],
  }),
  definition(SETTINGS_SEARCH_IDS.licenses, "about", "About", "Licenses", {
    keywords: ["legal", "third party", "notices"],
  }),
];

export const SETTINGS_SEARCH_BY_ID = Object.fromEntries(
  SETTINGS_SEARCH_DEFINITIONS.map((entry) => [entry.id, entry]),
) as Record<(typeof SETTINGS_SEARCH_IDS)[keyof typeof SETTINGS_SEARCH_IDS], SearchDefinition>;

export function getSettingsSearchEntries(availability: {
  updates: boolean;
  launchAtLogin: boolean;
  restoreWindow: boolean;
}): SettingsSearchEntry[] {
  return SETTINGS_SEARCH_DEFINITIONS.filter((entry) => {
    if (entry.group === "Updates" && !availability.updates) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.launchAtLogin && !availability.launchAtLogin) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.restoreWindow && !availability.restoreWindow) return false;
    return true;
  });
}
