import { describe, expect, it } from "vitest";

import { isSameManipulationState } from "./calendarManipulationState";
import type { CalendarManipulationState } from "./calendarManipulationState";

const moved = (changes: Partial<CalendarManipulationState> = {}): CalendarManipulationState => ({
  eventId: "review",
  moving: true,
  preview: {
    id: "review",
    title: "Review",
    startsAt: "2026-12-07T09:00:00.000Z",
    endsAt: "2026-12-07T10:00:00.000Z",
  },
  selection: null,
  releaseDate: "2026-12-07",
  invalid: false,
  ...changes,
});

const selection = (minute: number): CalendarManipulationState["selection"] => ({
  kind: "timed",
  start: { date: "2026-12-07", minute: 540 },
  end: { date: "2026-12-07", minute },
});

describe("isSameManipulationState", () => {
  it("treats separately resolved but equal positions as the same", () => {
    expect(isSameManipulationState(moved(), moved())).toBe(true);
    expect(
      isSameManipulationState(
        moved({ preview: null, selection: selection(600) }),
        moved({ preview: null, selection: selection(600) }),
      ),
    ).toBe(true);
  });

  it.each<[string, Partial<CalendarManipulationState>]>([
    ["event", { eventId: "other" }],
    ["start", { preview: { ...moved().preview!, startsAt: "2026-12-07T09:15:00.000Z" } }],
    ["end", { preview: { ...moved().preview!, endsAt: "2026-12-07T10:15:00.000Z" } }],
    ["selection", { selection: selection(615) }],
    ["release date", { releaseDate: "2026-12-08" }],
    ["validity", { invalid: true }],
  ])("detects a changed %s", (_, changes) => {
    expect(isSameManipulationState(moved(), moved(changes))).toBe(false);
  });

  it("treats the first position of a drag as a change", () => {
    expect(isSameManipulationState(null, moved())).toBe(false);
  });
});
