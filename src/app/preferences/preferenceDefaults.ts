import { DEFAULT_FONT_ID } from "../../design-system/typography/fonts";
import { DEFAULT_THEME_ID } from "../../design-system/themes/themes";
import type { CalendarView } from "../../features/calendar/calendar.types";
import { DEFAULT_DATE_FORMAT } from "../../shared/dateFormat";
import type { DateFormat } from "../../shared/dateFormat";
import type { KeymapOverrides } from "../keyboard/keymap";

import { AUTOMATIC_ACCENT, THEME_ACCENT } from "./preferenceOptions";
import type {
  Appearance,
  AppIcon,
  SidebarMaterial,
  Density,
  RadiusStep,
  LayoutPreset,
  SidebarPosition,
  EventStyle,
  StartupView,
  FirstDayOfWeek,
  TimeFormat,
  EventDuration,
  CalendarZoomMode,
  InterfaceFontSize,
  InterfaceScale,
  CalendarFontSize,
  MotionIntensity,
  RepeatingDrag,
  DragSensitivity,
  SnapInterval,
  SnoozeMinutes,
  MissedReminders,
  AlertHistoryDays,
} from "./preferenceOptions";
import { ALL_SIDEBAR_SECTIONS, DEFAULT_SIDEBAR_SECTIONS } from "./sidebarSections";
import type { CalendarSectionId, SidebarSectionPreference } from "./sidebarSections";
import { DEFAULT_TASK_PREFERENCES } from "./taskPreferences";
import type { TaskPreferences } from "./taskPreferences";
import { DEFAULT_VISIBLE_HOURS } from "./visibleHours";
import type { VisibleHours } from "./visibleHours";

export interface Preferences extends TaskPreferences {
  advancedSettings: boolean;
  appearance: Appearance;
  theme: string;
  darkTheme: string;
  accent: string;
  appIcon: AppIcon;
  sidebarMaterial: SidebarMaterial;
  density: Density;
  interfaceScale: InterfaceScale;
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
  sidebarSections: readonly SidebarSectionPreference<CalendarSectionId>[];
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

export const PREFERENCES_VERSION = 2;
export const LEGACY_PREFERENCES_VERSION = 1;

export const DEFAULT_PREFERENCES: Preferences = {
  ...DEFAULT_TASK_PREFERENCES,
  advancedSettings: false,
  appearance: "system",
  theme: DEFAULT_THEME_ID,
  darkTheme: DEFAULT_THEME_ID,
  accent: AUTOMATIC_ACCENT,
  appIcon: "yellow",
  sidebarMaterial: "automatic",
  density: "comfortable",
  interfaceScale: 100,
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
