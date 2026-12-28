import {
  DRAG_SENSITIVITY_OPTIONS,
  SNAP_INTERVAL_OPTIONS,
  CALENDAR_ZOOM_OPTIONS,
  DURATION_OPTIONS,
  FIRST_DAY_OPTIONS,
  STARTUP_VIEW_OPTIONS,
} from "../../utils/settingsOptions";
import { SETTINGS_SEARCH_IDS } from "../settingsSearchIds";
import { definition } from "./settingsDefinition";
import type { SearchDefinition } from "./settingsDefinition";

const advanced = true;

export const CALENDAR_SETTINGS: readonly SearchDefinition[] = [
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
];
