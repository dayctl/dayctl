import type { RepeatingDrag } from "../../../app/preferences/preferences";
import { FONTS } from "../../../design-system/typography/fonts";
import type { SelectItem } from "../../../design-system/components/Select/Select";
import {
  CALENDAR_FONT_SIZES,
  EVENT_DURATIONS,
  INTERFACE_FONT_SIZES,
  STARTUP_VIEWS,
} from "../../../app/preferences/preferences";
import { DATE_FORMATS } from "../../../shared/dateFormat";
import type {
  Appearance,
  MotionMode,
  CalendarZoomMode,
  EventDuration,
  FirstDayOfWeek,
  StartupView,
  TimeFormat,
} from "../../../app/preferences/preferences";

export const APPEARANCE_OPTIONS: readonly SelectItem<Appearance>[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export const MOTION_OPTIONS: readonly SelectItem<MotionMode>[] = [
  { value: "system", label: "System" },
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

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
