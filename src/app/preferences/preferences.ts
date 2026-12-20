import type { CalendarView } from "../../features/calendar/calendar.types";
import { DEFAULT_VISIBLE_HOURS, parseVisibleHours } from "./visibleHours";
import { DEFAULT_THEME_ID, findTheme } from "../../design-system/themes/themes";
import { DEFAULT_FONT_ID, findFont } from "../../design-system/typography/fonts";
import { DATE_FORMATS, DEFAULT_DATE_FORMAT } from "../../shared/dateFormat";
import type { DateFormat } from "../../shared/dateFormat";
import type { VisibleHours } from "./visibleHours";
import { DEFAULT_SIDEBAR_SECTIONS, parseSidebarSections } from "./sidebarSections";
import type { SidebarSectionPreference } from "./sidebarSections";
import { parseKeymap } from "../keyboard/keymap";
import type { KeymapOverrides } from "../keyboard/keymap";

export const PREFERENCES_STORAGE_KEY = "dayctl.preferences.v1";
export const PREFERENCES_VERSION = 1;

export const APPEARANCES = ["system", "light", "dark"] as const;
export const FIRST_DAYS_OF_WEEK = ["monday", "sunday"] as const;
export const TIME_FORMATS = ["24h", "12h"] as const;
export const EVENT_DURATIONS = [15, 30, 60, 90, 120] as const;
export const STARTUP_VIEWS = ["day", 2, 3, 4, 5, 6, "week", "month", "last"] as const;
export const VIEWS = ["day", 2, 3, 4, 5, 6, "week", "month"] as const;
export const CALENDAR_ZOOM_MODES = ["semantic", "time-grid"] as const;

export const INTERFACE_FONT_SIZES = [12, 13, 14, 15] as const;
export const CALENDAR_FONT_SIZES = [10, 11, 12, 13, 14] as const;
export const MOTION_MODES = ["system", "on", "off"] as const;
export const REPEATING_DRAG = ["ask", "occurrence"] as const;
export type Appearance = (typeof APPEARANCES)[number];
export type FirstDayOfWeek = (typeof FIRST_DAYS_OF_WEEK)[number];
export type TimeFormat = (typeof TIME_FORMATS)[number];
export type EventDuration = (typeof EVENT_DURATIONS)[number];
export type StartupView = (typeof STARTUP_VIEWS)[number];
export type CalendarZoomMode = (typeof CALENDAR_ZOOM_MODES)[number];
export type InterfaceFontSize = (typeof INTERFACE_FONT_SIZES)[number];
export type CalendarFontSize = (typeof CALENDAR_FONT_SIZES)[number];
export type MotionMode = (typeof MOTION_MODES)[number];
export type RepeatingDrag = (typeof REPEATING_DRAG)[number];

export interface Preferences {
  appearance: Appearance;
  theme: string;
  startupView: StartupView;
  lastView: CalendarView;
  firstDayOfWeek: FirstDayOfWeek;
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  eventDuration: EventDuration;
  vimEnabled: boolean;
  visibleHours: VisibleHours;
  automaticPatchUpdates: boolean;
  calendarZoomMode: CalendarZoomMode;
  showWeekNumbers: boolean;
  calendarScrollSnap: boolean;
  restoreSession: boolean;
  restoreWindow: boolean;
  font: string;
  fontSize: InterfaceFontSize;
  calendarFont: string;
  calendarFontSize: CalendarFontSize;
  motion: MotionMode;
  activityIndicators: boolean;
  sidebarSections: readonly SidebarSectionPreference[];
  shortcutHints: boolean;
  showCursor: boolean;
  showStatusBar: boolean;
  showScheduledTime: boolean;
  keymap: KeymapOverrides;
  repeatingDrag: RepeatingDrag;
}

export const DEFAULT_PREFERENCES: Preferences = {
  appearance: "system",
  theme: DEFAULT_THEME_ID,
  startupView: "last",
  lastView: "month",
  firstDayOfWeek: "monday",
  timeFormat: "24h",
  dateFormat: DEFAULT_DATE_FORMAT,
  eventDuration: 60,
  vimEnabled: true,
  visibleHours: DEFAULT_VISIBLE_HOURS,
  automaticPatchUpdates: true,
  calendarZoomMode: "time-grid",
  showWeekNumbers: true,
  calendarScrollSnap: false,
  restoreSession: false,
  restoreWindow: false,
  font: DEFAULT_FONT_ID,
  fontSize: 13,
  calendarFont: DEFAULT_FONT_ID,
  calendarFontSize: 12,
  motion: "system",
  activityIndicators: true,
  sidebarSections: DEFAULT_SIDEBAR_SECTIONS,
  shortcutHints: true,
  showCursor: true,
  showStatusBar: true,
  showScheduledTime: true,
  keymap: {},
  repeatingDrag: "ask",
};

function pick<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function parsePreferences(value: unknown): Preferences {
  if (typeof value !== "object" || value === null) {
    return DEFAULT_PREFERENCES;
  }

  const data = value as Record<string, unknown>;

  if (data.version !== PREFERENCES_VERSION) {
    return DEFAULT_PREFERENCES;
  }

  return {
    appearance: pick(APPEARANCES, data.appearance, DEFAULT_PREFERENCES.appearance),
    theme: findTheme(data.theme)?.id ?? DEFAULT_PREFERENCES.theme,
    startupView: pick(STARTUP_VIEWS, data.startupView, DEFAULT_PREFERENCES.startupView),
    lastView: pick(VIEWS, data.lastView, DEFAULT_PREFERENCES.lastView),
    firstDayOfWeek: pick(
      FIRST_DAYS_OF_WEEK,
      data.firstDayOfWeek,
      DEFAULT_PREFERENCES.firstDayOfWeek,
    ),
    timeFormat: pick(TIME_FORMATS, data.timeFormat, DEFAULT_PREFERENCES.timeFormat),
    dateFormat: pick(DATE_FORMATS, data.dateFormat, DEFAULT_PREFERENCES.dateFormat),
    eventDuration: pick(EVENT_DURATIONS, data.eventDuration, DEFAULT_PREFERENCES.eventDuration),
    vimEnabled: flag(data.vimEnabled, DEFAULT_PREFERENCES.vimEnabled),
    visibleHours: parseVisibleHours(data.visibleHours),
    automaticPatchUpdates: flag(
      data.automaticPatchUpdates,
      DEFAULT_PREFERENCES.automaticPatchUpdates,
    ),
    calendarZoomMode: pick(
      CALENDAR_ZOOM_MODES,
      data.calendarZoomMode,
      DEFAULT_PREFERENCES.calendarZoomMode,
    ),
    showWeekNumbers: flag(data.showWeekNumbers, DEFAULT_PREFERENCES.showWeekNumbers),
    calendarScrollSnap: flag(data.calendarScrollSnap, DEFAULT_PREFERENCES.calendarScrollSnap),
    restoreSession: flag(data.restoreSession, DEFAULT_PREFERENCES.restoreSession),
    restoreWindow: flag(data.restoreWindow, DEFAULT_PREFERENCES.restoreWindow),
    font: findFont(data.font)?.id ?? DEFAULT_PREFERENCES.font,
    fontSize: pick(INTERFACE_FONT_SIZES, data.fontSize, DEFAULT_PREFERENCES.fontSize),
    calendarFont:
      findFont(data.calendarFont)?.id ??
      findFont(data.font)?.id ??
      DEFAULT_PREFERENCES.calendarFont,
    calendarFontSize: pick(
      CALENDAR_FONT_SIZES,
      data.calendarFontSize,
      DEFAULT_PREFERENCES.calendarFontSize,
    ),
    motion: pick(
      MOTION_MODES,
      data.motion,
      data.animationsEnabled === false ? "off" : DEFAULT_PREFERENCES.motion,
    ),
    activityIndicators: flag(data.activityIndicators, DEFAULT_PREFERENCES.activityIndicators),
    sidebarSections: parseSidebarSections(data.sidebarSections),
    shortcutHints: flag(data.shortcutHints, DEFAULT_PREFERENCES.shortcutHints),
    showCursor: flag(data.showCursor, DEFAULT_PREFERENCES.showCursor),
    showStatusBar: flag(data.showStatusBar, DEFAULT_PREFERENCES.showStatusBar),
    showScheduledTime: flag(data.showScheduledTime, DEFAULT_PREFERENCES.showScheduledTime),
    keymap: parseKeymap(data.keymap),
    repeatingDrag: pick(REPEATING_DRAG, data.repeatingDrag, DEFAULT_PREFERENCES.repeatingDrag),
  };
}

export function loadPreferences(): Preferences {
  try {
    const stored = localStorage.getItem(PREFERENCES_STORAGE_KEY);

    return stored ? parsePreferences(JSON.parse(stored)) : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(preferences: Preferences): void {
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
