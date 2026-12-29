import type { AlertHistoryDays } from "../../../app/preferences/preferenceOptions";
import type { MissedReminders } from "../../../app/preferences/preferenceOptions";
import type { SnoozeMinutes } from "../../../app/preferences/preferenceOptions";
import type { RepeatingDrag } from "../../../app/preferences/preferenceOptions";
import type { AppIcon } from "../../../app/preferences/preferenceOptions";
import { FONTS } from "../../../design-system/typography/fonts";
import type { SelectItem } from "../../../design-system/components/Select/Select";
import { ALERT_HISTORY_DAYS } from "../../../app/preferences/preferenceOptions";
import { SNOOZE_MINUTES } from "../../../app/preferences/preferenceOptions";
import { CALENDAR_FONT_SIZES } from "../../../app/preferences/preferenceOptions";
import { INTERFACE_SCALES } from "../../../app/preferences/preferenceOptions";
import { INTERFACE_FONT_SIZES } from "../../../app/preferences/preferenceOptions";
import { STARTUP_VIEWS } from "../../../app/preferences/preferenceOptions";
import { EVENT_DURATIONS } from "../../../app/preferences/preferenceOptions";
import { DATE_FORMATS } from "../../../shared/dateFormat";
import { RADIUS_STEPS } from "../../../app/preferences/preferenceOptions";
import { SNAP_INTERVALS } from "../../../app/preferences/preferenceOptions";
import { LAYOUT_PRESET_DEFINITIONS } from "../../../app/layouts/layoutPresets";
import type { SidebarMaterial } from "../../../app/preferences/preferenceOptions";
import type { Density } from "../../../app/preferences/preferenceOptions";
import type { EventStyle } from "../../../app/preferences/preferenceOptions";
import type { SidebarPosition } from "../../../app/preferences/preferenceOptions";
import type { LayoutPreset } from "../../../app/preferences/preferenceOptions";
import type { DragSensitivity } from "../../../app/preferences/preferenceOptions";
import type { MotionIntensity } from "../../../app/preferences/preferenceOptions";
import type { CalendarZoomMode } from "../../../app/preferences/preferenceOptions";
import type { StartupView } from "../../../app/preferences/preferenceOptions";
import type { EventDuration } from "../../../app/preferences/preferenceOptions";
import type { TimeFormat } from "../../../app/preferences/preferenceOptions";
import type { FirstDayOfWeek } from "../../../app/preferences/preferenceOptions";
import type { Appearance } from "../../../app/preferences/preferenceOptions";

export const APPEARANCE_OPTIONS: readonly SelectItem<Appearance>[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Automatic" },
];

export const ACCENT_OPTIONS: readonly SelectItem<string>[] = [
  { value: "#0a7aff", label: "Blue" },
  { value: "#9a4fe0", label: "Purple" },
  { value: "#e8488f", label: "Pink" },
  { value: "#e5484d", label: "Red" },
  { value: "#f0801a", label: "Orange" },
  { value: "#2f9e5b", label: "Green" },
  { value: "#7c7c83", label: "Graphite" },
];

export const DENSITY_OPTIONS: readonly SelectItem<Density>[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
  { value: "spacious", label: "Spacious" },
];

export const EVENT_STYLE_OPTIONS: readonly SelectItem<EventStyle>[] = [
  { value: "soft", label: "Soft" },
  { value: "solid", label: "Solid" },
  { value: "outline", label: "Outline" },
  { value: "minimal", label: "Minimal" },
  { value: "classic", label: "Classic" },
];

export const APP_ICON_OPTIONS: readonly SelectItem<AppIcon>[] = [
  { value: "yellow", label: "Yellow" },
  { value: "black", label: "Black" },
  { value: "white", label: "White" },
];

export const SIDEBAR_MATERIAL_OPTIONS: readonly SelectItem<SidebarMaterial>[] = [
  { value: "automatic", label: "Automatic" },
  { value: "solid", label: "Solid" },
  { value: "translucent", label: "Translucent" },
];

export const SIDEBAR_POSITION_OPTIONS: readonly SelectItem<SidebarPosition>[] = [
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
];

export const LAYOUT_PRESET_OPTIONS: readonly SelectItem<LayoutPreset>[] =
  LAYOUT_PRESET_DEFINITIONS.map(({ id, label }) => ({ value: id, label }));

export const RADIUS_OPTIONS: readonly SelectItem<string>[] = RADIUS_STEPS.map((radius) => ({
  value: String(radius),
  label: radius === 0 ? "Square" : `${radius} px`,
}));

export const MOTION_OPTIONS: readonly SelectItem<MotionIntensity>[] = [
  { value: "off", label: "Off" },
  { value: "subtle", label: "Subtle" },
  { value: "balanced", label: "Balanced" },
  { value: "playful", label: "Playful" },
];

export const DRAG_SENSITIVITY_OPTIONS: readonly SelectItem<DragSensitivity>[] = [
  { value: "low", label: "Low" },
  { value: "standard", label: "Standard" },
  { value: "high", label: "High" },
];

export const SNAP_INTERVAL_OPTIONS: readonly SelectItem<string>[] = SNAP_INTERVALS.map(
  (minutes) => ({ value: String(minutes), label: `${minutes} minutes` }),
);

export const SNOOZE_OPTIONS: readonly SelectItem<string>[] = SNOOZE_MINUTES.map((minutes) => ({
  value: String(minutes),
  label: minutes === 60 ? "1 hour" : `${minutes} minutes`,
}));

export const MISSED_REMINDER_OPTIONS: readonly SelectItem<MissedReminders>[] = [
  { value: "notify", label: "Show them late" },
  { value: "history", label: "Only add to history" },
];

export const ALERT_HISTORY_OPTIONS: readonly SelectItem<string>[] = [
  { value: "0", label: "Off" },
  { value: "1", label: "1 day" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
];

export function parseSnooze(value: string): SnoozeMinutes {
  return SNOOZE_MINUTES.find((minutes) => String(minutes) === value) ?? 10;
}

export function parseHistoryDays(value: string): AlertHistoryDays {
  return ALERT_HISTORY_DAYS.find((days) => String(days) === value) ?? 7;
}

export const FIRST_DAY_OPTIONS: readonly SelectItem<FirstDayOfWeek>[] = [
  { value: "monday", label: "Monday" },
  { value: "sunday", label: "Sunday" },
];

export const TIME_FORMAT_OPTIONS: readonly SelectItem<TimeFormat>[] = [
  { value: "24h", label: "24-hour" },
  { value: "12h", label: "12-hour" },
];

export const FONT_OPTIONS: readonly SelectItem<string>[] = FONTS.map(({ id, label }) => ({
  value: id,
  label,
}));

const sizeOptions = (sizes: readonly number[]): SelectItem<string>[] =>
  sizes.map((size) => ({ value: String(size), label: `${size} px` }));

export const INTERFACE_FONT_SIZE_OPTIONS = sizeOptions(INTERFACE_FONT_SIZES);
export const CALENDAR_FONT_SIZE_OPTIONS = sizeOptions(CALENDAR_FONT_SIZES);

export const INTERFACE_SCALE_OPTIONS: readonly SelectItem<string>[] = INTERFACE_SCALES.map(
  (scale) => ({ value: String(scale), label: `${scale}%` }),
);

export function parseSize<T extends number>(sizes: readonly T[], value: string, fallback: T): T {
  return sizes.find((size) => String(size) === value) ?? fallback;
}

export const CALENDAR_ZOOM_OPTIONS: readonly SelectItem<CalendarZoomMode>[] = [
  { value: "time-grid", label: "Time grid zoom" },
  { value: "semantic", label: "Switch calendar views" },
];

export const DATE_FORMAT_OPTIONS = DATE_FORMATS.map((value) => ({ value, label: value }));

const STARTUP_LABELS: Record<StartupView, string> = {
  day: "Day",
  2: "2 days",
  3: "3 days",
  4: "4 days",
  5: "5 days",
  6: "6 days",
  week: "Week",
  month: "Month",
  last: "Last used",
};

export const STARTUP_VIEW_OPTIONS: readonly SelectItem<string>[] = STARTUP_VIEWS.map((view) => ({
  value: String(view),
  label: STARTUP_LABELS[view],
}));

export const DURATION_OPTIONS: readonly SelectItem<string>[] = EVENT_DURATIONS.map((minutes) => ({
  value: String(minutes),
  label: `${minutes} minutes`,
}));

export function parseStartupView(value: string): StartupView {
  return STARTUP_VIEWS.find((view) => String(view) === value) ?? "month";
}

export function parseDuration(value: string): EventDuration {
  return EVENT_DURATIONS.find((minutes) => String(minutes) === value) ?? 60;
}

export const REPEATING_DRAG_OPTIONS: { value: RepeatingDrag; label: string }[] = [
  { value: "ask", label: "Ask every time" },
  { value: "occurrence", label: "Change this event only" },
];
