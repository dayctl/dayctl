import { parseKeymap } from "../keyboard/keymap";
import { readReminders } from "../../shared/reminders";
import { DATE_FORMATS } from "../../shared/dateFormat";
import { findFont } from "../../design-system/typography/fonts";
import { findTheme } from "../../design-system/themes/themes";
import {
  DEFAULT_PREFERENCES,
  LEGACY_DEFAULT_PREFERENCES,
  LEGACY_PREFERENCES_VERSION,
  PREFERENCES_VERSION,
} from "./preferenceDefaults";
import type { Preferences } from "./preferenceDefaults";
import {
  ACCENT_KEYWORDS,
  VIEWS,
  TIME_FORMATS,
  STARTUP_VIEWS,
  SNOOZE_MINUTES,
  SNAP_INTERVALS,
  SIDEBAR_POSITIONS,
  SIDEBAR_MATERIALS,
  REPEATING_DRAG,
  RADIUS_STEPS,
  MOTION_INTENSITIES,
  MISSED_REMINDERS,
  LAYOUT_PRESETS,
  INTERFACE_FONT_SIZES,
  INTERFACE_SCALES,
  FIRST_DAYS_OF_WEEK,
  EVENT_STYLES,
  EVENT_DURATIONS,
  DRAG_SENSITIVITIES,
  DENSITIES,
  CALENDAR_ZOOM_MODES,
  CALENDAR_FONT_SIZES,
  APPEARANCES,
  APP_ICONS,
  ALERT_HISTORY_DAYS,
} from "./preferenceOptions";
import { parseVisibleHours } from "./visibleHours";
import { parseSidebarSections } from "./sidebarSections";
import { parseTaskPreferences } from "./taskPreferences";

export function pick<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

export function parseAccent(value: unknown, fallback: string): string {
  const accent = typeof value === "string" ? value.toLowerCase() : "";

  return ACCENT_KEYWORDS.includes(accent) || /^#[0-9a-f]{6}$/.test(accent) ? accent : fallback;
}

export function parseMotion(value: unknown): unknown {
  return value === "system" || value === "on" ? "balanced" : value;
}

export function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function parseCommandTable(value: unknown): Readonly<Record<string, string>> {
  return typeof value !== "object" || value === null || Array.isArray(value)
    ? {}
    : Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
}

export function parsePreferences(value: unknown): Preferences {
  if (typeof value !== "object" || value === null) {
    return DEFAULT_PREFERENCES;
  }

  const data = value as Record<string, unknown>;

  if (data.version === LEGACY_PREFERENCES_VERSION) {
    return completePreferences(data, LEGACY_DEFAULT_PREFERENCES);
  }

  return data.version === PREFERENCES_VERSION
    ? completePreferences(data, DEFAULT_PREFERENCES)
    : DEFAULT_PREFERENCES;
}

export function completePreferences(
  data: Record<string, unknown>,
  defaults: Preferences,
): Preferences {
  return {
    ...parseTaskPreferences(data, defaults),
    advancedSettings: flag(data.advancedSettings, defaults.advancedSettings),
    appearance: pick(APPEARANCES, data.appearance, defaults.appearance),
    theme: findTheme(data.theme)?.id ?? defaults.theme,
    darkTheme: findTheme(data.darkTheme)?.id ?? findTheme(data.theme)?.id ?? defaults.darkTheme,
    accent: parseAccent(data.accent, defaults.accent),
    appIcon: pick(APP_ICONS, data.appIcon, defaults.appIcon),
    sidebarMaterial: pick(SIDEBAR_MATERIALS, data.sidebarMaterial, defaults.sidebarMaterial),
    density: pick(DENSITIES, data.density, defaults.density),
    interfaceScale: pick(INTERFACE_SCALES, data.interfaceScale, defaults.interfaceScale),
    radius: pick(RADIUS_STEPS, data.radius, defaults.radius),
    layoutPreset: pick(LAYOUT_PRESETS, data.layoutPreset, defaults.layoutPreset),
    sidebarPosition: pick(SIDEBAR_POSITIONS, data.sidebarPosition, defaults.sidebarPosition),
    showToolbar: flag(data.showToolbar, defaults.showToolbar),
    showContextPanel: flag(data.showContextPanel, defaults.showContextPanel),
    showGridLines: flag(data.showGridLines, defaults.showGridLines),
    eventStyle: pick(EVENT_STYLES, data.eventStyle, defaults.eventStyle),
    dimPastEvents: flag(data.dimPastEvents, defaults.dimPastEvents),
    startupView: pick(STARTUP_VIEWS, data.startupView, defaults.startupView),
    lastView: pick(VIEWS, data.lastView, defaults.lastView),
    firstDayOfWeek: pick(FIRST_DAYS_OF_WEEK, data.firstDayOfWeek, defaults.firstDayOfWeek),
    timeFormat: pick(TIME_FORMATS, data.timeFormat, defaults.timeFormat),
    dateFormat: pick(DATE_FORMATS, data.dateFormat, defaults.dateFormat),
    eventDuration: pick(EVENT_DURATIONS, data.eventDuration, defaults.eventDuration),
    vimEnabled: flag(data.vimEnabled, defaults.vimEnabled),
    visibleHours: parseVisibleHours(data.visibleHours),
    automaticPatchUpdates: flag(data.automaticPatchUpdates, defaults.automaticPatchUpdates),
    showWhatsNew: flag(data.showWhatsNew, defaults.showWhatsNew),
    calendarZoomMode: pick(CALENDAR_ZOOM_MODES, data.calendarZoomMode, defaults.calendarZoomMode),
    showWeekNumbers: flag(data.showWeekNumbers, defaults.showWeekNumbers),
    calendarScrollSnap: flag(data.calendarScrollSnap, defaults.calendarScrollSnap),
    restoreSession: flag(data.restoreSession, defaults.restoreSession),
    restoreWindow: flag(data.restoreWindow, defaults.restoreWindow),
    font: findFont(data.font)?.id ?? defaults.font,
    fontSize: pick(INTERFACE_FONT_SIZES, data.fontSize, defaults.fontSize),
    calendarFont:
      findFont(data.calendarFont)?.id ?? findFont(data.font)?.id ?? defaults.calendarFont,
    calendarFontSize: pick(CALENDAR_FONT_SIZES, data.calendarFontSize, defaults.calendarFontSize),
    motion: pick(
      MOTION_INTENSITIES,
      parseMotion(data.motion),
      data.animationsEnabled === false ? "off" : defaults.motion,
    ),
    activityIndicators: flag(data.activityIndicators, defaults.activityIndicators),
    sidebarSections: parseSidebarSections(data.sidebarSections, defaults.sidebarSections),
    shortcutHints: flag(data.shortcutHints, defaults.shortcutHints),
    showCursor: flag(data.showCursor, defaults.showCursor),
    showStatusBar: flag(data.showStatusBar, defaults.showStatusBar),
    showScheduledTime: flag(data.showScheduledTime, defaults.showScheduledTime),
    keymap: parseKeymap(data.keymap),
    commandAliases: parseCommandTable(data.commandAliases),
    keybindings: parseCommandTable(data.keybindings),
    repeatingDrag: pick(REPEATING_DRAG, data.repeatingDrag, defaults.repeatingDrag),
    dragHaptics: flag(data.dragHaptics, defaults.dragHaptics),
    dragTilt: flag(data.dragTilt, defaults.dragTilt),
    dragSensitivity: pick(DRAG_SENSITIVITIES, data.dragSensitivity, defaults.dragSensitivity),
    longPressDrag: flag(data.longPressDrag, defaults.longPressDrag),
    snapInterval: pick(SNAP_INTERVALS, data.snapInterval, defaults.snapInterval),
    nativeAlerts: flag(data.nativeAlerts, defaults.nativeAlerts),
    inAppAlerts: flag(data.inAppAlerts, defaults.inAppAlerts),
    alertSound: flag(data.alertSound, defaults.alertSound),
    defaultReminders: readReminders(data.defaultReminders) ?? defaults.defaultReminders,
    allDayReminders: readReminders(data.allDayReminders) ?? defaults.allDayReminders,
    syncedReminders: flag(data.syncedReminders, defaults.syncedReminders),
    snoozeMinutes: pick(SNOOZE_MINUTES, data.snoozeMinutes, defaults.snoozeMinutes),
    missedReminders: pick(MISSED_REMINDERS, data.missedReminders, defaults.missedReminders),
    alertDetails: flag(data.alertDetails, defaults.alertDetails),
    alertHistoryDays: pick(ALERT_HISTORY_DAYS, data.alertHistoryDays, defaults.alertHistoryDays),
    runInBackground: flag(data.runInBackground, defaults.runInBackground),
    showMenuBar: flag(data.showMenuBar, defaults.showMenuBar),
    menuBarCountdown: flag(data.menuBarCountdown, defaults.menuBarCountdown),
  };
}
