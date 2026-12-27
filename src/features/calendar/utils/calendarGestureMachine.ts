import { CALENDAR_GESTURE as config } from "./calendarGestureConfig";
import { exceedsDragThreshold } from "../../../shared/interactions/dragThreshold";

export type CalendarGestureDecision = "wait" | "manipulate" | "swipe" | "abandon";

interface GestureMovement {
  pointerType: string;
  armed: boolean;
  manipulable: boolean;
  immediate: boolean;
  requiresHold?: boolean;
  dx: number;
  dy: number;
  thresholdScale?: number;
}

export function decideGesture({
  pointerType,
  armed,
  manipulable,
  immediate,
  requiresHold = false,
  dx,
  dy,
  thresholdScale = 1,
}: GestureMovement): CalendarGestureDecision {
  const mouse = pointerType === "mouse";

  if (!exceedsDragThreshold(dx, dy, pointerType, thresholdScale)) {
    return "wait";
  }

  if (manipulable && ((mouse && !requiresHold) || armed || immediate)) {
    return "manipulate";
  }

  if (!mouse && !armed && Math.abs(dx) > Math.abs(dy) * config.axisRatio) {
    return "swipe";
  }

  return "abandon";
}
