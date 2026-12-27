import {
  ACCENT_OPTIONS,
  ALERT_HISTORY_OPTIONS,
  APP_ICON_OPTIONS,
  MISSED_REMINDER_OPTIONS,
  SNOOZE_OPTIONS,
  DRAG_SENSITIVITY_OPTIONS,
  MOTION_OPTIONS,
  SNAP_INTERVAL_OPTIONS,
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
  DENSITY_OPTIONS,
  EVENT_STYLE_OPTIONS,
  LAYOUT_PRESET_OPTIONS,
  RADIUS_OPTIONS,
  SIDEBAR_MATERIAL_OPTIONS,
  SIDEBAR_POSITION_OPTIONS,
} from "../utils/settingsOptions";
import { THEMES } from "../../../design-system/themes/themes";
import type { SettingsSearchEntry } from "./settingsSearch.types";
import type { SettingsSectionId } from "../settingsSections";
import { SETTINGS_SEARCH_IDS } from "./settingsSearchIds";

export { SETTINGS_SEARCH_IDS };

const advanced = true;

type SearchDefinition = Omit<SettingsSearchEntry, "section"> & { section: SettingsSectionId };

function definition(
  id: string,
  section: SettingsSectionId,
  group: string,
  label: string,
  details: Pick<SearchDefinition, "description" | "keywords" | "options" | "advanced"> = {},
): SearchDefinition {
  return { id, section, group, label, ...details };
}

export const SETTINGS_SEARCH_DEFINITIONS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.launchAtLogin, "general", "Startup", "Launch at login", {
    keywords: ["startup", "open at login"],
  }),
  definition(SETTINGS_SEARCH_IDS.restoreSession, "general", "Startup", "Return to the last date", {
    description: "Otherwise dayctl opens on today.",
    keywords: ["remember", "restore last session", "resume", "selected date"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.restoreWindow,
    "general",
    "Startup",
    "Restore window size and position",
    { keywords: ["window restoration", "geometry"] },
  ),
  definition(SETTINGS_SEARCH_IDS.dateFormat, "general", "Date and time", "Date format", {
    options: DATE_FORMAT_OPTIONS.map(({ label }) => label),
    keywords: ["regional", "dates"],
  }),
  definition(SETTINGS_SEARCH_IDS.timeFormat, "general", "Date and time", "Time format", {
    options: TIME_FORMAT_OPTIONS.map(({ label }) => label),
    keywords: ["regional", "12-hour", "24-hour", "clock"],
  }),
  definition(SETTINGS_SEARCH_IDS.accounts, "accounts", "Accounts", "Calendar accounts", {
    keywords: ["connect", "Google", "CalDAV", "synchronization"],
  }),
  definition(SETTINGS_SEARCH_IDS.defaultCalendar, "calendar", "New events", "Default calendar", {
    keywords: ["events", "new event"],
  }),
  definition(SETTINGS_SEARCH_IDS.eventDuration, "calendar", "New events", "Event duration", {
    options: DURATION_OPTIONS.map(({ label }) => label),
    keywords: ["default event length"],
  }),
  definition(SETTINGS_SEARCH_IDS.startupView, "calendar", "View", "Startup view", {
    options: STARTUP_VIEW_OPTIONS.map(({ label }) => label),
    keywords: ["day", "week", "month"],
  }),
  definition(SETTINGS_SEARCH_IDS.firstDay, "calendar", "View", "Week starts on", {
    options: FIRST_DAY_OPTIONS.map(({ label }) => label),
    keywords: ["first day of week"],
  }),
  definition(SETTINGS_SEARCH_IDS.weekNumbers, "calendar", "View", "Week numbers", {
    keywords: ["ISO week", "week number"],
  }),
  definition(SETTINGS_SEARCH_IDS.fullDay, "calendar", "View", "Show full day", {
    keywords: ["visible hours"],
  }),
  definition(SETTINGS_SEARCH_IDS.visibleFrom, "calendar", "View", "From", {
    keywords: ["visible hours", "start time"],
  }),
  definition(SETTINGS_SEARCH_IDS.visibleUntil, "calendar", "View", "Until", {
    keywords: ["visible hours", "end time"],
  }),
  definition(SETTINGS_SEARCH_IDS.showGridLines, "calendar", "View", "Show grid lines", {
    advanced,
    description: "Hour and day separators in timed views.",
    keywords: ["grid", "lines", "separators"],
  }),
  definition(SETTINGS_SEARCH_IDS.pinchGesture, "calendar", "Scrolling", "Pinch gesture", {
    advanced,
    options: CALENDAR_ZOOM_OPTIONS.map(({ label }) => label),
    keywords: ["zoom", "semantic zoom", "time grid"],
  }),
  definition(SETTINGS_SEARCH_IDS.snapToPeriod, "calendar", "Scrolling", "Snap to period", {
    advanced,
    description: "Stop on whole weeks or months. When off, scrolling stops on any day.",
    keywords: ["scroll", "snapping"],
  }),
  definition(SETTINGS_SEARCH_IDS.snapInterval, "calendar", "Moving events", "Snap to", {
    advanced,
    options: SNAP_INTERVAL_OPTIONS.map(({ label }) => label),
    keywords: ["interval", "grid", "drag", "resize", "minutes"],
  }),
  definition(SETTINGS_SEARCH_IDS.dragSensitivity, "calendar", "Moving events", "Drag sensitivity", {
    advanced,
    description: "How far the pointer moves before a drag starts.",
    options: DRAG_SENSITIVITY_OPTIONS.map(({ label }) => label),
    keywords: ["threshold", "distance", "mouse"],
  }),
  definition(SETTINGS_SEARCH_IDS.longPressDrag, "calendar", "Moving events", "Hold to pick up", {
    advanced,
    description: "Hold an event still to lift it. Short clicks open it as usual.",
    keywords: ["long press", "press and hold", "drag"],
  }),
  definition(SETTINGS_SEARCH_IDS.dragTilt, "calendar", "Moving events", "Tilt while dragging", {
    advanced,
    description: "Used with Balanced and Playful animations.",
    keywords: ["rotate", "lean", "motion", "animation"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.dragHaptics,
    "calendar",
    "Moving events",
    "Haptic feedback while dragging",
    {
      advanced,
      description: "Feel hours and days on a Force Touch trackpad.",
      keywords: ["trackpad", "vibration", "snap", "drag"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.repeatingDrag,
    "calendar",
    "Moving events",
    "When moving or resizing repeating events",
    {
      advanced,
      description: "The series never changes unasked.",
      options: ["Ask every time", "Change this event only"],
      keywords: ["recurring", "drag", "resize", "scope"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.nativeAlerts, "notifications", "Alerts", "macOS notifications", {
    description: "Banners from macOS, also when the calendar window is closed.",
    keywords: ["alerts", "reminders", "banner", "native"],
  }),
  definition(SETTINGS_SEARCH_IDS.notificationPermission, "notifications", "Alerts", "Permission", {
    keywords: ["allow notifications", "denied", "system settings"],
  }),
  definition(SETTINGS_SEARCH_IDS.inAppAlerts, "notifications", "Alerts", "In-app alerts", {
    description:
      "Shown inside the calendar window while it is in front, or when macOS cannot notify you.",
    keywords: ["calendar window", "reminders", "snackbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.alertSound, "notifications", "Alerts", "Play a sound", {
    keywords: ["silent", "mute", "notification sound"],
  }),
  definition(SETTINGS_SEARCH_IDS.testNotification, "notifications", "Alerts", "Test notification", {
    keywords: ["try", "check"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.defaultReminders,
    "notifications",
    "Reminders for new events",
    "Events with a time",
    { keywords: ["default reminder", "alarm", "notify before"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.allDayReminders,
    "notifications",
    "Reminders for new events",
    "All-day events",
    { keywords: ["default reminder", "alarm"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.showMenuBar,
    "notifications",
    "Menu bar",
    "Show calendar in the menu bar",
    {
      description: "dayctl keeps running when you close its window.",
      keywords: ["status item", "tray", "upcoming events", "popover"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.menuBarCountdown,
    "notifications",
    "Menu bar",
    "Time until the next event",
    { advanced, keywords: ["countdown", "status item"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.runInBackground,
    "notifications",
    "Delivery",
    "Keep running when the window is closed",
    { advanced, description: "Quit dayctl to stop it.", keywords: ["background", "close"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.syncedReminders,
    "notifications",
    "Delivery",
    "Reminders from connected calendars",
    {
      advanced,
      description: "Google Calendar pop-ups and CalDAV alarms.",
      keywords: ["google", "caldav", "sync", "alarm"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.alertDetails, "notifications", "Delivery", "Show event details", {
    advanced,
    description: "When off, notifications hide the title and location.",
    keywords: ["privacy", "lock screen", "title"],
  }),
  definition(SETTINGS_SEARCH_IDS.snoozeMinutes, "notifications", "Delivery", "Snooze for", {
    advanced,
    options: SNOOZE_OPTIONS.map(({ label }) => label),
    keywords: ["remind again", "later"],
  }),
  definition(SETTINGS_SEARCH_IDS.missedReminders, "notifications", "Delivery", "Missed reminders", {
    advanced,
    description: "From when your Mac was asleep or dayctl was not running.",
    options: MISSED_REMINDER_OPTIONS.map(({ label }) => label),
    keywords: ["late", "overdue", "sleep"],
  }),
  definition(SETTINGS_SEARCH_IDS.alertHistory, "notifications", "Delivery", "Keep history", {
    advanced,
    options: ALERT_HISTORY_OPTIONS.map(({ label }) => label),
    keywords: ["notification history", "retention"],
  }),
  definition(SETTINGS_SEARCH_IDS.colorMode, "appearance", "Color mode", "Color mode", {
    options: APPEARANCE_OPTIONS.map(({ label }) => label),
    keywords: ["light", "dark", "system default"],
  }),
  definition(SETTINGS_SEARCH_IDS.accent, "appearance", "Color", "Accent color", {
    options: ACCENT_OPTIONS.map(({ label }) => label),
    keywords: ["highlight", "system accent"],
  }),
  definition(SETTINGS_SEARCH_IDS.customAccent, "appearance", "Color", "Custom accent color", {
    advanced,
    keywords: ["highlight", "hex", "color picker", "custom color"],
  }),
  definition(SETTINGS_SEARCH_IDS.sidebarMaterial, "appearance", "Color", "Sidebar background", {
    options: SIDEBAR_MATERIAL_OPTIONS.map(({ label }) => label),
    keywords: ["translucent", "transparency", "material", "vibrancy", "glass"],
  }),
  definition(SETTINGS_SEARCH_IDS.appIcon, "appearance", "App icon", "App icon", {
    description: "Shown while dayctl is running.",
    options: APP_ICON_OPTIONS.map(({ label }) => label),
    keywords: ["dock", "logo", "brand"],
  }),
  definition(SETTINGS_SEARCH_IDS.eventStyle, "appearance", "Events", "Event style", {
    options: EVENT_STYLE_OPTIONS.map(({ label }) => label),
    keywords: ["soft", "solid", "outline", "minimal", "classic", "appearance"],
  }),
  definition(SETTINGS_SEARCH_IDS.dimPastEvents, "appearance", "Events", "Dim past events", {
    keywords: ["past", "ended", "fade", "opacity"],
  }),
  definition(SETTINGS_SEARCH_IDS.animations, "appearance", "Motion", "Animations", {
    description: "Reduce Motion in macOS always turns animations off.",
    options: MOTION_OPTIONS.map(({ label }) => label),
    keywords: ["motion", "transitions", "animation", "reduce motion", "intensity"],
  }),
  definition(SETTINGS_SEARCH_IDS.theme, "appearance", "Themes", "Light theme", {
    advanced,
    description: "The palette used in light mode.",
    options: [...new Set(THEMES.flatMap(({ label, names }) => [label, names.light, names.dark]))],
    keywords: ["theme", "palette", "colors", "color scheme"],
  }),
  definition(SETTINGS_SEARCH_IDS.darkTheme, "appearance", "Themes", "Dark theme", {
    advanced,
    description: "The palette used in dark mode.",
    options: [...new Set(THEMES.flatMap(({ label, names }) => [label, names.dark]))],
    keywords: ["theme", "palette", "colors", "dark"],
  }),
  definition(SETTINGS_SEARCH_IDS.fontFamily, "appearance", "Typography", "Interface font", {
    advanced,
    options: FONT_OPTIONS.map(({ label }) => label),
    keywords: ["font family", "typeface", "system default", "jetbrains mono"],
  }),
  definition(SETTINGS_SEARCH_IDS.fontSize, "appearance", "Typography", "Interface font size", {
    advanced,
    options: INTERFACE_FONT_SIZE_OPTIONS.map(({ label }) => label),
    keywords: ["text size", "scale"],
  }),
  definition(SETTINGS_SEARCH_IDS.calendarFont, "appearance", "Typography", "Calendar font", {
    advanced,
    options: FONT_OPTIONS.map(({ label }) => label),
    keywords: ["font family", "typeface", "grid", "events"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.calendarFontSize,
    "appearance",
    "Typography",
    "Calendar font size",
    {
      advanced,
      options: CALENDAR_FONT_SIZE_OPTIONS.map(({ label }) => label),
      keywords: ["text size", "event text", "time labels"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.density, "appearance", "Spacing and shape", "Density", {
    advanced,
    options: DENSITY_OPTIONS.map(({ label }) => label),
    keywords: ["compact", "spacing", "comfortable"],
  }),
  definition(SETTINGS_SEARCH_IDS.radius, "appearance", "Spacing and shape", "Corner radius", {
    advanced,
    options: RADIUS_OPTIONS.map(({ label }) => label),
    keywords: ["rounded", "square", "corners"],
  }),
  definition(SETTINGS_SEARCH_IDS.keymap, "keyboard", "Navigation", "Keymap", {
    advanced,
    options: ["Standard", "Vim"],
    keywords: ["keyboard navigation", "modal", "profile", "vim mode"],
  }),
  definition(SETTINGS_SEARCH_IDS.showCursor, "keyboard", "Navigation", "Keyboard cursor", {
    advanced,
    description: "Highlight the day and time that keys act on.",
    keywords: ["cursor visibility"],
  }),
  definition(SETTINGS_SEARCH_IDS.shortcutHints, "keyboard", "Navigation", "Shortcut hints", {
    advanced,
    description: "Show shortcuts in tooltips and the status bar.",
    keywords: ["tooltips", "status bar"],
  }),
  definition(SETTINGS_SEARCH_IDS.layoutPreset, "workspace", "Layout", "Layout", {
    advanced,
    description: "A starting point for the arrangement below.",
    options: LAYOUT_PRESET_OPTIONS.map(({ label }) => label),
    keywords: ["preset", "workspace", "focus", "classic", "essential"],
  }),
  definition(SETTINGS_SEARCH_IDS.sidebarPosition, "workspace", "Sidebar", "Sidebar position", {
    advanced,
    options: SIDEBAR_POSITION_OPTIONS.map(({ label }) => label),
    keywords: ["left", "right", "side"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.activityIndicators,
    "workspace",
    "Sidebar",
    "Activity indicators",
    {
      advanced,
      description: "Mark days with events in the small calendar.",
      keywords: ["dots", "mini calendar", "events"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.showToolbar, "workspace", "Calendar", "Show toolbar", {
    advanced,
    keywords: ["header", "hide toolbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.showScheduledTime, "workspace", "Calendar", "Scheduled time", {
    advanced,
    description: "Show the hours booked in the visible days.",
    keywords: ["workload", "toolbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.showContextPanel, "workspace", "Calendar", "Show context panel", {
    advanced,
    description: "The day agenda and selected event details.",
    keywords: ["right panel", "details", "agenda"],
  }),
  definition(SETTINGS_SEARCH_IDS.showStatusBar, "workspace", "Calendar", "Status bar", {
    advanced,
    description: "Keyboard mode and hints.",
    keywords: ["footer", "hide"],
  }),
  definition(SETTINGS_SEARCH_IDS.configurationFile, "configuration", "File", "Configuration file", {
    advanced,
    keywords: ["toml", "config", "dotfile", "open", "reload"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.configurationImport,
    "configuration",
    "Transfer",
    "Import settings",
    {
      advanced,
      keywords: ["toml", "config", "restore"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.configurationExport,
    "configuration",
    "Transfer",
    "Export settings",
    {
      advanced,
      keywords: ["toml", "config", "backup"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.configurationReset,
    "configuration",
    "Reset",
    "Reset all settings",
    {
      advanced,
      keywords: ["defaults", "toml", "config"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.automaticPatches, "about", "Updates", "Automatic patches", {
    description: "Download patch updates automatically.",
    keywords: ["automatic patch updates"],
  }),
  definition(SETTINGS_SEARCH_IDS.showWhatsNew, "about", "Updates", "Show what’s new", {
    description: "Offer the release notes once after an update.",
    keywords: ["release notes", "what's new", "changelog"],
    advanced: true,
  }),
  definition(SETTINGS_SEARCH_IDS.releaseChannel, "about", "Updates", "Release channel", {
    keywords: ["stable"],
  }),
  definition(SETTINGS_SEARCH_IDS.checkUpdates, "about", "Updates", "Check for updates", {
    keywords: ["update"],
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
