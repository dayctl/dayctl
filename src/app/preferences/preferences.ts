import type { CalendarView } from "../../features/calendar/calendar.types";
import { DEFAULT_VISIBLE_HOURS, parseVisibleHours } from "./visibleHours";
import { DEFAULT_THEME_ID, findTheme } from "../../design-system/themes/themes";
import { DEFAULT_FONT_ID, findFont } from "../../design-system/typography/fonts";
import { DATE_FORMATS, DEFAULT_DATE_FORMAT } from "../../shared/dateFormat";
import type { DateFormat } from "../../shared/dateFormat";
import type { VisibleHours } from "./visibleHours";
import {
  ALL_SIDEBAR_SECTIONS,
  DEFAULT_SIDEBAR_SECTIONS,
  parseSidebarSections,
} from "./sidebarSections";
import type { SidebarSectionPreference } from "./sidebarSections";
import { SIDEBAR_STORAGE_KEY } from "../layouts/sidebarLayout";
import { readReminders } from "../../shared/reminders";
import { parseKeymap } from "../keyboard/keymap";
import type { KeymapOverrides } from "../keyboard/keymap";

export const PREFERENCES_STORAGE_KEY = "dayctl.preferences.v1";
export const PREFERENCES_VERSION = 2;
const LEGACY_PREFERENCES_VERSION = 1;

export const APPEARANCES = ["system", "light", "dark"] as const;
export const FIRST_DAYS_OF_WEEK = ["monday", "sunday"] as const;
export const TIME_FORMATS = ["24h", "12h"] as const;
export const EVENT_DURATIONS = [15, 30, 60, 90, 120] as const;
export const STARTUP_VIEWS = ["day", 2, 3, 4, 5, 6, "week", "month", "last"] as const;
export const VIEWS = ["day", 2, 3, 4, 5, 6, "week", "month"] as const;
export const CALENDAR_ZOOM_MODES = ["semantic", "time-grid"] as const;

export const INTERFACE_FONT_SIZES = [12, 13, 14, 15] as const;
export const CALENDAR_FONT_SIZES = [10, 11, 12, 13, 14] as const;
export const MOTION_INTENSITIES = ["off", "subtle", "balanced", "playful"] as const;
export const SNAP_INTERVALS = [5, 10, 15, 30] as const;
export const DRAG_SENSITIVITIES = ["low", "standard", "high"] as const;
export const SNOOZE_MINUTES = [5, 10, 15, 30, 60] as const;
export const MISSED_REMINDERS = ["notify", "history"] as const;
export const ALERT_HISTORY_DAYS = [0, 1, 7, 30] as const;
export const LAYOUT_PRESETS = ["workspace", "essential", "focus", "classic"] as const;
export const SIDEBAR_POSITIONS = ["left", "right"] as const;
export const EVENT_STYLES = ["soft", "solid", "outline", "minimal", "classic"] as const;
export const DENSITIES = ["compact", "comfortable", "spacious"] as const;
export const RADIUS_STEPS = [0, 2, 4, 6, 8, 12] as const;
export const APP_ICONS = ["yellow", "black", "white"] as const;
export const SIDEBAR_MATERIALS = ["automatic", "solid", "translucent"] as const;
export const AUTOMATIC_ACCENT = "automatic";
export const SYSTEM_ACCENT = "system";
export const THEME_ACCENT = "theme";
const ACCENT_KEYWORDS: readonly string[] = [AUTOMATIC_ACCENT, SYSTEM_ACCENT, THEME_ACCENT];
export const REPEATING_DRAG = ["ask", "occurrence"] as const;
export type Appearance = (typeof APPEARANCES)[number];
export type FirstDayOfWeek = (typeof FIRST_DAYS_OF_WEEK)[number];
export type TimeFormat = (typeof TIME_FORMATS)[number];
export type EventDuration = (typeof EVENT_DURATIONS)[number];
export type StartupView = (typeof STARTUP_VIEWS)[number];
export type CalendarZoomMode = (typeof CALENDAR_ZOOM_MODES)[number];
export type InterfaceFontSize = (typeof INTERFACE_FONT_SIZES)[number];
export type CalendarFontSize = (typeof CALENDAR_FONT_SIZES)[number];
export type MotionIntensity = (typeof MOTION_INTENSITIES)[number];
export type SnapInterval = (typeof SNAP_INTERVALS)[number];
export type DragSensitivity = (typeof DRAG_SENSITIVITIES)[number];
export type LayoutPreset = (typeof LAYOUT_PRESETS)[number];
export type SidebarPosition = (typeof SIDEBAR_POSITIONS)[number];
export type EventStyle = (typeof EVENT_STYLES)[number];
export type Density = (typeof DENSITIES)[number];
export type RadiusStep = (typeof RADIUS_STEPS)[number];
export type AppIcon = (typeof APP_ICONS)[number];
export type SidebarMaterial = (typeof SIDEBAR_MATERIALS)[number];
export type RepeatingDrag = (typeof REPEATING_DRAG)[number];
export type SnoozeMinutes = (typeof SNOOZE_MINUTES)[number];
export type MissedReminders = (typeof MISSED_REMINDERS)[number];
export type AlertHistoryDays = (typeof ALERT_HISTORY_DAYS)[number];

export interface Preferences {
  advancedSettings: boolean;
  appearance: Appearance;
  theme: string;
  darkTheme: string;
  accent: string;
  appIcon: AppIcon;
  sidebarMaterial: SidebarMaterial;
  density: Density;
  radius: RadiusStep;
  layoutPreset: LayoutPreset;
  sidebarPosition: SidebarPosition;
  showToolbar: boolean;
  showContextPanel: boolean;
  showGridLines: boolean;
  eventStyle: EventStyle;
  dimPastEvents: boolean;
  startupView: StartupView;
  lastView: CalendarView;
  firstDayOfWeek: FirstDayOfWeek;
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  eventDuration: EventDuration;
  vimEnabled: boolean;
  visibleHours: VisibleHours;
  automaticPatchUpdates: boolean;
  showWhatsNew: boolean;
  calendarZoomMode: CalendarZoomMode;
  showWeekNumbers: boolean;
  calendarScrollSnap: boolean;
  restoreSession: boolean;
  restoreWindow: boolean;
  font: string;
  fontSize: InterfaceFontSize;
  calendarFont: string;
  calendarFontSize: CalendarFontSize;
  motion: MotionIntensity;
  activityIndicators: boolean;
  sidebarSections: readonly SidebarSectionPreference[];
  shortcutHints: boolean;
  showCursor: boolean;
  showStatusBar: boolean;
  showScheduledTime: boolean;
  keymap: KeymapOverrides;
  commandAliases: Readonly<Record<string, string>>;
  keybindings: Readonly<Record<string, string>>;
  repeatingDrag: RepeatingDrag;
  dragHaptics: boolean;
  dragTilt: boolean;
  dragSensitivity: DragSensitivity;
  longPressDrag: boolean;
  snapInterval: SnapInterval;
  nativeAlerts: boolean;
  inAppAlerts: boolean;
  alertSound: boolean;
  defaultReminders: readonly number[];
  allDayReminders: readonly number[];
  syncedReminders: boolean;
  snoozeMinutes: SnoozeMinutes;
  missedReminders: MissedReminders;
  alertDetails: boolean;
  alertHistoryDays: AlertHistoryDays;
  runInBackground: boolean;
  showMenuBar: boolean;
  menuBarCountdown: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  advancedSettings: false,
  appearance: "system",
  theme: DEFAULT_THEME_ID,
  darkTheme: DEFAULT_THEME_ID,
  accent: AUTOMATIC_ACCENT,
  appIcon: "yellow",
  sidebarMaterial: "automatic",
  density: "comfortable",
  radius: 6,
  layoutPreset: "essential",
  sidebarPosition: "left",
  showToolbar: true,
  showContextPanel: false,
  showGridLines: true,
  eventStyle: "soft",
  dimPastEvents: true,
  startupView: "week",
  lastView: "week",
  firstDayOfWeek: "monday",
  timeFormat: "24h",
  dateFormat: DEFAULT_DATE_FORMAT,
  eventDuration: 60,
  vimEnabled: false,
  visibleHours: DEFAULT_VISIBLE_HOURS,
  automaticPatchUpdates: true,
  showWhatsNew: true,
  calendarZoomMode: "time-grid",
  showWeekNumbers: false,
  calendarScrollSnap: false,
  restoreSession: false,
  restoreWindow: false,
  font: DEFAULT_FONT_ID,
  fontSize: 13,
  calendarFont: DEFAULT_FONT_ID,
  calendarFontSize: 12,
  motion: "balanced",
  activityIndicators: false,
  sidebarSections: DEFAULT_SIDEBAR_SECTIONS,
  shortcutHints: true,
  showCursor: false,
  showStatusBar: false,
  showScheduledTime: false,
  keymap: {},
  commandAliases: {},
  keybindings: {},
  repeatingDrag: "ask",
  dragHaptics: false,
  dragTilt: true,
  dragSensitivity: "standard",
  longPressDrag: false,
  snapInterval: 15,
  nativeAlerts: true,
  inAppAlerts: true,
  alertSound: true,
  defaultReminders: [10],
  allDayReminders: [],
  syncedReminders: true,
  snoozeMinutes: 10,
  missedReminders: "notify",
  alertDetails: true,
  alertHistoryDays: 7,
  runInBackground: false,
  showMenuBar: false,
  menuBarCountdown: false,
};

export const LEGACY_DEFAULT_PREFERENCES: Preferences = {
  ...DEFAULT_PREFERENCES,
  advancedSettings: true,
  accent: THEME_ACCENT,
  layoutPreset: "workspace",
  startupView: "last",
  lastView: "month",
  vimEnabled: true,
  showWeekNumbers: true,
  activityIndicators: true,
  sidebarSections: ALL_SIDEBAR_SECTIONS,
  showCursor: true,
  showStatusBar: true,
  showScheduledTime: true,
};

function pick<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

export function parseAccent(value: unknown, fallback: string): string {
  const accent = typeof value === "string" ? value.toLowerCase() : "";

  return ACCENT_KEYWORDS.includes(accent) || /^#[0-9a-f]{6}$/.test(accent) ? accent : fallback;
}

export function parseMotion(value: unknown): unknown {
  return value === "system" || value === "on" ? "balanced" : value;
}

function flag(value: unknown, fallback: boolean): boolean {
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
    advancedSettings: flag(data.advancedSettings, defaults.advancedSettings),
    appearance: pick(APPEARANCES, data.appearance, defaults.appearance),
    theme: findTheme(data.theme)?.id ?? defaults.theme,
    darkTheme: findTheme(data.darkTheme)?.id ?? findTheme(data.theme)?.id ?? defaults.darkTheme,
    accent: parseAccent(data.accent, defaults.accent),
    appIcon: pick(APP_ICONS, data.appIcon, defaults.appIcon),
    sidebarMaterial: pick(SIDEBAR_MATERIALS, data.sidebarMaterial, defaults.sidebarMaterial),
    density: pick(DENSITIES, data.density, defaults.density),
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
