import { parseMotion } from "../preferences/preferenceParsing";
import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import type { Preferences } from "../preferences/preferenceDefaults";
import type { SidebarSectionPreference } from "../preferences/sidebarSections";
import type { VisibleHours } from "../preferences/visibleHours";
import { areRemindersEqual, readReminders } from "../../shared/reminders";

export const CONFIGURATION_SCHEMA_VERSION = 2;
export const LEGACY_SCHEMA_VERSION = 1;

export type ConfiguredPreference = Exclude<keyof Preferences, "lastView">;

export interface ConfigurationField {
  key: string;
  preference: ConfiguredPreference;
  expected: string;
  encode?: (value: never) => unknown;
  decode?: (value: unknown) => unknown;
  matches?: (written: unknown, accepted: unknown) => boolean;
}

const FLAG = "true or false";

function field(
  key: string,
  preference: ConfiguredPreference,
  expected: string,
  options: Pick<ConfigurationField, "encode" | "decode" | "matches"> = {},
): ConfigurationField {
  return { key, preference, expected, ...options };
}

function decodeVisibleHours(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;

  const { full_day, start, end } = value as Record<string, unknown>;
  const { fullDay, startHour, endHour } = DEFAULT_PREFERENCES.visibleHours;

  return {
    fullDay: full_day ?? fullDay,
    startHour: start ?? startHour,
    endHour: end ?? endHour,
  };
}

function matchesSections(written: unknown, accepted: unknown): boolean {
  const sections = accepted as readonly SidebarSectionPreference[];

  return (
    Array.isArray(written) &&
    written.every((entry: unknown, index) => {
      const { id, visible = true } = (entry ?? {}) as Record<string, unknown>;

      return sections[index]?.id === id && sections[index]?.visible === visible;
    })
  );
}

const REMINDERS = "up to 8 whole minutes before the event, from -1440 to 40320";

function matchesReminders(written: unknown, accepted: unknown): boolean {
  const reminders = readReminders(written);

  return reminders !== null && areRemindersEqual(reminders, accepted as readonly number[]);
}

export const CONFIGURATION_FIELDS: readonly ConfigurationField[] = [
  field("general.restore_session", "restoreSession", FLAG),
  field("general.restore_window", "restoreWindow", FLAG),
  field("general.time_format", "timeFormat", "24h or 12h"),
  field("general.date_format", "dateFormat", "a supported date format"),
  field("general.advanced_settings", "advancedSettings", FLAG),
  field("general.automatic_patch_updates", "automaticPatchUpdates", FLAG),
  field("general.show_whats_new", "showWhatsNew", FLAG),
  field("appearance.mode", "appearance", "system, light or dark"),
  field("appearance.light_theme", "theme", "an installed theme id"),
  field("appearance.dark_theme", "darkTheme", "an installed theme id"),
  field("appearance.accent", "accent", "automatic, system, theme or a #RRGGBB color", {
    matches: (written, accepted) =>
      typeof written === "string" && written.toLowerCase() === accepted,
  }),
  field("appearance.app_icon", "appIcon", "yellow, black or white"),
  field("appearance.sidebar_material", "sidebarMaterial", "automatic, solid or translucent"),
  field("appearance.colored_icons", "coloredIcons", FLAG),
  field("appearance.interface_scale", "interfaceScale", "80, 90, 100, 110, 120, 125 or 150"),
  field("appearance.density", "density", "compact, comfortable or spacious"),
  field("appearance.radius", "radius", "0, 2, 4, 6, 8 or 12"),
  field("typography.interface_family", "font", "an installed font id"),
  field("typography.interface_size", "fontSize", "12 to 15"),
  field("typography.calendar_family", "calendarFont", "an installed font id"),
  field("typography.calendar_size", "calendarFontSize", "10 to 14"),
  field("layout.startup_workspace", "startupWorkspace", "calendar, tasks or last"),
  field("layout.workspace_order", "workspaceOrder", "a list with calendar and tasks"),
  field("layout.preset", "layoutPreset", "workspace, essential, focus or classic"),
  field("layout.sidebar_position", "sidebarPosition", "left or right"),
  field(
    "layout.sidebar_sections",
    "sidebarSections",
    "a list of { id, visible } with miniCalendar, timeline, calendars or tasks",
    { matches: matchesSections },
  ),
  field(
    "layout.task_sidebar_sections",
    "taskSidebarSections",
    "a list of { id, visible } with views, lists or tags",
    { matches: matchesSections },
  ),
  field("layout.toolbar_visible", "showToolbar", FLAG),
  field("layout.context_panel_visible", "showContextPanel", FLAG),
  field("layout.statusbar_visible", "showStatusBar", FLAG),
  field("layout.scheduled_time_visible", "showScheduledTime", FLAG),
  field("layout.activity_indicators", "activityIndicators", FLAG),
  field("calendar.default_view", "startupView", "day, 2 to 6, week, month or last"),
  field("calendar.week_start", "firstDayOfWeek", "monday or sunday"),
  field("calendar.visible_hours", "visibleHours", "whole hours, with start before end", {
    encode: ({ fullDay, startHour, endHour }: VisibleHours) => ({
      full_day: fullDay,
      start: startHour,
      end: endHour,
    }),
    decode: decodeVisibleHours,
  }),
  field("calendar.scroll_snap", "calendarScrollSnap", FLAG),
  field("calendar.pinch", "calendarZoomMode", "time-grid or semantic"),
  field("calendar.show_week_numbers", "showWeekNumbers", FLAG),
  field("calendar.show_grid_lines", "showGridLines", FLAG),
  field("events.style", "eventStyle", "soft, solid, outline, minimal or classic"),
  field("events.dim_past", "dimPastEvents", FLAG),
  field("events.default_duration", "eventDuration", "15, 30, 60, 90 or 120"),
  field("events.repeating_drag", "repeatingDrag", "ask or occurrence"),
  field("events.drag_haptics", "dragHaptics", FLAG),
  field("events.drag_tilt", "dragTilt", FLAG),
  field("events.drag_sensitivity", "dragSensitivity", "low, standard or high"),
  field("events.long_press_drag", "longPressDrag", FLAG),
  field("events.snap_interval", "snapInterval", "5, 10, 15 or 30"),
  field("tasks.default_view", "taskView", "inbox, today, upcoming, anytime, someday or last"),
  field("tasks.default_list", "taskList", "inbox or the id of a list"),
  field("tasks.layout", "taskLayout", "list, details or planning"),
  field("tasks.content_width", "taskWidth", "comfortable, wide or full"),
  field("tasks.grouping", "taskGrouping", "schedule, list, priority or none"),
  field("tasks.sorting", "taskSort", "manual, due, scheduled, priority, title or created"),
  field(
    "tasks.row_details",
    "taskRowDetails",
    "a list with schedule, due, estimate, subtasks, tags or list",
  ),
  field("tasks.block_style", "taskBlockStyle", "outline or filled"),
  field("tasks.default_block_duration", "taskBlockDuration", "15, 30, 60, 90 or 120"),
  field("tasks.show_time_blocks", "showTaskBlocks", FLAG),
  field("tasks.show_due_dates", "showTaskDueDates", FLAG),
  field("notifications.native", "nativeAlerts", FLAG),
  field("notifications.in_app", "inAppAlerts", FLAG),
  field("notifications.sound", "alertSound", FLAG),
  field("notifications.default_reminders", "defaultReminders", REMINDERS, {
    matches: matchesReminders,
  }),
  field("notifications.all_day_reminders", "allDayReminders", REMINDERS, {
    matches: matchesReminders,
  }),
  field("notifications.synced_reminders", "syncedReminders", FLAG),
  field("notifications.snooze", "snoozeMinutes", "5, 10, 15, 30 or 60"),
  field("notifications.missed", "missedReminders", "notify or history"),
  field("notifications.show_details", "alertDetails", FLAG),
  field("notifications.history_days", "alertHistoryDays", "0, 1, 7 or 30"),
  field("notifications.background", "runInBackground", FLAG),
  field("menu_bar.visible", "showMenuBar", FLAG),
  field("menu_bar.countdown", "menuBarCountdown", FLAG),
  field("motion.mode", "motion", "off, subtle, balanced or playful", {
    decode: parseMotion,
    matches: (written, accepted) => parseMotion(written) === accepted,
  }),
  field("keyboard.vim", "vimEnabled", FLAG),
  field("keyboard.cursor_visible", "showCursor", FLAG),
  field("keyboard.shortcut_hints", "shortcutHints", FLAG),
  field("keyboard.keymap", "keymap", "a list of valid shortcuts for a known command"),
  field("aliases", "commandAliases", "a command in quotes"),
  field("keybindings", "keybindings", "a command in quotes"),
];
