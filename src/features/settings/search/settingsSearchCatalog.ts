import {
  DATE_FORMAT_OPTIONS,
  TIME_FORMAT_OPTIONS,
  APPEARANCE_OPTIONS,
  FONT_OPTIONS,
  CALENDAR_ZOOM_OPTIONS,
  DURATION_OPTIONS,
  FIRST_DAY_OPTIONS,
  STARTUP_VIEW_OPTIONS,
} from "../utils/settingsOptions";
import { THEMES } from "../../../design-system/themes/themes";
import type { SettingsSearchEntry } from "./settingsSearch.types";
import type { SettingsSectionId } from "../settingsSections";

export const SETTINGS_SEARCH_IDS = {
  launchAtLogin: "settings-general-launch-at-login",
  restoreSession: "settings-general-restore-session",
  dateFormat: "settings-general-date-format",
  timeFormat: "settings-general-time-format",
  restoreWindow: "settings-general-restore-window",
  colorMode: "settings-appearance-color-mode",
  theme: "settings-appearance-theme",
  fontFamily: "settings-appearance-font-family",
  animations: "settings-appearance-animations",
  defaultCalendar: "settings-calendar-default-calendar",
  startupView: "settings-calendar-startup-view",
  firstDay: "settings-calendar-first-day",
  eventDuration: "settings-calendar-event-duration",
  weekNumbers: "settings-calendar-week-numbers",
  fullDay: "settings-calendar-full-day",
  visibleFrom: "settings-calendar-visible-from",
  visibleUntil: "settings-calendar-visible-until",
  pinchGesture: "settings-calendar-pinch-gesture",
  snapToPeriod: "settings-calendar-snap-to-period",
  repeatingDrag: "settings-calendar-repeating-drag",
  keymap: "settings-keyboard-keymap",
  shortcutHints: "settings-keyboard-shortcut-hints",
  automaticPatches: "settings-updates-automatic-patches",
  releaseChannel: "settings-updates-release-channel",
  checkUpdates: "settings-updates-check",
  accounts: "settings-accounts-connect",
  changelog: "settings-about-changelog",
  repository: "settings-about-repository",
} as const;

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
  definition(SETTINGS_SEARCH_IDS.fontFamily, "appearance", "Typography", "Font family", {
    options: FONT_OPTIONS.map(({ label }) => label),
    keywords: ["typeface", "system default", "jetbrains mono"],
  }),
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
  definition(SETTINGS_SEARCH_IDS.shortcutHints, "keyboard", "Keyboard", "Shortcut hints", {
    description: "Show shortcuts in the status bar and tooltips.",
    keywords: ["tooltips", "status bar"],
  }),
  definition(SETTINGS_SEARCH_IDS.automaticPatches, "updates", "Updates", "Automatic patches", {
    description: "Download patch updates automatically.",
    keywords: ["automatic patch updates"],
  }),
  definition(SETTINGS_SEARCH_IDS.releaseChannel, "updates", "Updates", "Release channel", {
    keywords: ["stable"],
  }),
  definition(SETTINGS_SEARCH_IDS.checkUpdates, "updates", "Updates", "Check for updates", {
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
    if (entry.section === "updates" && !availability.updates) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.launchAtLogin && !availability.launchAtLogin) return false;
    if (entry.id === SETTINGS_SEARCH_IDS.restoreWindow && !availability.restoreWindow) return false;
    return true;
  });
}
