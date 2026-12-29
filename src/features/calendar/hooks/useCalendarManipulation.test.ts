// @vitest-environment jsdom
import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CalendarEvent } from "../../events/event.types";
import { localDateTimeToIso } from "../../events/utils/eventDate";
import type { CalendarDragPhase, CalendarManipulationKind } from "../utils/calendarGesture.types";
import { useCalendarGestures } from "./useCalendarGestures";
import { useCalendarManipulation } from "./useCalendarManipulation";

const DATE = "2026-12-07";
const EVENT: CalendarEvent = {
  id: "review",
  title: "Review",
  startsAt: localDateTimeToIso(DATE, "09:00"),
  endsAt: localDateTimeToIso(DATE, "10:00"),
};

let column: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = `<div id="root"><div data-pager-current><div data-gesture="slot" data-date="${DATE}"></div></div></div>`;
  column = document.querySelector<HTMLElement>('[data-gesture="slot"]')!;
  column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
  document.elementFromPoint = () => column;
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

function renderManipulation(kind: CalendarManipulationKind) {
  let renders = 0;
  const options = {
    rootRef: { current: document.querySelector<HTMLElement>("#root") },
    events: [EVENT],
    enabled: true,
    timeFormat: "24h" as const,
    dateFormat: "DD.MM.YYYY" as const,
    haptics: false,
    snapMinutes: 15,
    isSaving: () => false,
    onSourceChange: vi.fn(),
    onCommit: vi.fn(),
    onSelectRange: vi.fn(),
  };
  const { result } = renderHook(() => {
    renders += 1;
    return useCalendarManipulation(options);
  });

  function drag(phase: CalendarDragPhase, y: number) {
    const before = renders;
    act(() =>
      result.current.onDrag(phase, {
        kind,
        eventId: EVENT.id,
        sourceDate: DATE,
        origin: { x: 10, y: 540 },
        position: { x: 10, y },
      }),
    );
    return renders - before;
  }

  return { result, drag, options };
}

describe("useCalendarManipulation", () => {
  it.each(["move", "resize-end", "create"] as const)(
    "renders a %s only when the snapped position changes",
    (kind) => {
      const { result, drag } = renderManipulation(kind);
      expect(drag("start", 540)).toBe(1);
      expect(drag("move", 600)).toBe(1);

      const snapped = result.current.state;
      expect([601, 602, 603, 604, 605, 600].map((y) => drag("move", y))).toEqual([
        0, 0, 0, 0, 0, 0,
      ]);
      expect(result.current.state).toBe(snapped);

      expect(drag("move", 615)).toBe(1);
      expect(result.current.state).not.toBe(snapped);
      expect(drag("move", 616)).toBe(0);
    },
  );

  it("renders once when the pointer leaves and re-enters a valid target", () => {
    const { result, drag } = renderManipulation("move");
    drag("start", 540);
    drag("move", 600);

    document.elementFromPoint = () => null;
    expect([600, 610, 620].map((y) => drag("move", y))).toEqual([1, 0, 0]);
    expect(result.current.state?.invalid).toBe(true);

    document.elementFromPoint = () => column;
    expect([600, 601].map((y) => drag("move", y))).toEqual([1, 0]);
    expect(result.current.state?.invalid).toBe(false);
  });

  it("shows the same position again in a new drag after a cancel", () => {
    const { result, drag } = renderManipulation("move");
    drag("start", 540);
    drag("move", 600);
    const { preview } = result.current.state!;

    expect(drag("cancel", 600)).toBe(1);
    expect(result.current.state).toBeNull();

    drag("start", 540);
    drag("move", 600);
    expect(result.current.state?.preview).toEqual(preview);
  });

  it.each(["move", "resize-end"] as const)(
    "saves the day under a stationary pointer when a %s is released before the next frame",
    (kind) => {
      const root = document.querySelector<HTMLElement>("#root")!;
      root.getBoundingClientRect = () => ({ left: 0, right: 1000 }) as DOMRect;
      root.insertAdjacentHTML(
        "beforeend",
        `<button data-gesture="${kind === "move" ? "event" : "resize"}" data-edge="end" data-draggable="true" data-event-id="${EVENT.id}" data-date="${DATE}"></button>`,
      );
      const handle = root.querySelector("button")!;
      const nextDay = column.cloneNode() as HTMLElement;
      nextDay.dataset.date = "2026-12-08";
      nextDay.getBoundingClientRect = () => column.getBoundingClientRect();
      column.after(nextDay);

      const { result, options } = renderManipulation(kind);
      renderHook(() =>
        useCalendarGestures(options.rootRef, {
          onSwipe: vi.fn(),
          onTap: vi.fn(),
          onLongPress: vi.fn(),
          onDrag: (phase, session) => result.current.onDrag(phase, session),
        }),
      );
      const pointer = (type: "pointerDown" | "pointerMove" | "pointerUp", clientX: number) =>
        fireEvent[type](handle, {
          pointerType: "mouse",
          pointerId: 1,
          button: 0,
          clientX,
          clientY: 600,
        });

      pointer("pointerDown", 500);
      pointer("pointerMove", 520);
      document.elementFromPoint = () => nextDay;
      pointer("pointerUp", 520);

      expect(options.onCommit).toHaveBeenCalledExactlyOnceWith(
        EVENT,
        expect.objectContaining(
          kind === "move"
            ? { startsAt: localDateTimeToIso("2026-12-08", "09:00") }
            : { startsAt: EVENT.startsAt, endsAt: localDateTimeToIso("2026-12-08", "10:00") },
        ),
      );
    },
  );
});
