export const CALENDAR_GESTURE = {
  edge: 20,
  longPressMs: 500,
  holdMs: 300,
  axisRatio: 1.2,
  velocityWindowMs: 100,
  clickSuppressionMs: 350,
} as const;

export const LONG_PRESS_MS = CALENDAR_GESTURE.longPressMs;

export const DRAG_THRESHOLD_SCALE = { low: 1.8, standard: 1, high: 0.6 } as const;

export const GESTURE_IGNORED_SELECTOR =
  "input, textarea, select, [contenteditable], [data-swipe-ignore]";
