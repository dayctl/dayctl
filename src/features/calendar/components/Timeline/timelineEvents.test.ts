import { expect, it } from "vitest";

import { getTimelineState } from "./timelineEvents";
import type { CalendarEvent } from "../../../events/event.types";

const event = {
  startsAt: new Date(2026, 0, 5, 9).toISOString(),
  endsAt: new Date(2026, 0, 5, 10).toISOString(),
} as CalendarEvent;

it.each([
  [new Date(2026, 0, 5, 8, 59), "upcoming"],
  [new Date(2026, 0, 5, 9), "current"],
  [new Date(2026, 0, 5, 10), "past"],
])("at %s the event is %s", (now, state) => {
  expect(getTimelineState(event, now)).toBe(state);
});
