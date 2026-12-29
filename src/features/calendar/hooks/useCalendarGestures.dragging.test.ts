// @vitest-environment jsdom
import { cleanup, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LONG_PRESS_MS } from "./useCalendarGestures";
import { CALENDAR_GESTURE } from "../utils/calendarGestureConfig";
import { setup } from "./useCalendarGestures.testSupport";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.runAllTimers();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("useCalendarGestures", () => {
  it("pans with the middle mouse button without starting an event drag", () => {
    const { pan, onSwipe, onDrag, onNavigationStart, container } = setup();

    pan("pointerDown", 300, 200);
    pan("pointerMove", 150, 203);
    pan("pointerUp", 150, 203);

    expect(onSwipe).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe(
      "translate3d(-150px, 0px, 0px)",
    );
    expect(onDrag).not.toHaveBeenCalled();
    expect(onNavigationStart).toHaveBeenCalledOnce();
  });

  it("separates tap from long press and cancels a moved long press", () => {
    const { touch, onTap, onLongPress } = setup();

    touch("pointerDown", 180, 300);
    touch("pointerUp", 180, 300);
    expect(onTap).toHaveBeenCalledTimes(1);

    touch("pointerDown", 180, 300);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    touch("pointerUp", 180, 300);
    expect(onLongPress).toHaveBeenCalledTimes(1);

    touch("pointerDown", 180, 300);
    touch("pointerMove", 180, 330);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    touch("pointerUp", 180, 330);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("starts a desktop drag after crossing the movement threshold", () => {
    const { mouse, onDrag, onSwipe } = setup();

    mouse("pointerDown", 180, 300);
    mouse("pointerMove", 182, 302);

    expect(onDrag).not.toHaveBeenCalled();

    mouse("pointerMove", 180, 320);
    mouse("pointerMove", 200, 350);
    mouse("pointerUp", 200, 350);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "move", "move", "end"]);

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("requires resting on an event first when holding to pick up is on", () => {
    const { mouse, event, onDrag } = setup({ longPressDrag: true });

    mouse("pointerDown", 180, 300, event);
    mouse("pointerMove", 200, 340, event);
    vi.advanceTimersByTime(CALENDAR_GESTURE.holdMs);
    mouse("pointerUp", 200, 340, event);
    expect(onDrag).not.toHaveBeenCalled();

    mouse("pointerDown", 180, 300, event);
    vi.advanceTimersByTime(CALENDAR_GESTURE.holdMs);
    mouse("pointerMove", 200, 340, event);
    mouse("pointerUp", 200, 340, event);
    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "move", "move", "end"]);
  });

  it("starts a touch drag after a long press", () => {
    const { touch, event, onDrag, onLongPress, onSwipe } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerMove", 180, 340, event);
    touch("pointerMove", 240, 380, event);
    touch("pointerUp", 240, 380, event);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "move", "move", "end"]);

    expect(onDrag).toHaveBeenLastCalledWith("end", {
      kind: "move",
      eventId: "event-1",
      sourceDate: "2026-12-05",
      origin: { x: 180, y: 300 },
      position: { x: 240, y: 380 },
    });

    expect(onLongPress).not.toHaveBeenCalled();
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("preserves the event menu for a stationary long press", () => {
    const { touch, event, onLongPress, onDrag } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerUp", 180, 300, event);

    expect(onLongPress).toHaveBeenCalledExactlyOnceWith(event, 300, 180);

    expect(onDrag).not.toHaveBeenCalled();
  });

  it("does not drag an event before the long press threshold", () => {
    const { touch, event, onDrag, onLongPress } = setup();

    touch("pointerDown", 180, 300, event);
    touch("pointerMove", 180, 340, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerUp", 180, 340, event);

    expect(onDrag).not.toHaveBeenCalled();
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("cancels a drag without committing on pointer cancel", () => {
    const { touch, event, onDrag } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerMove", 180, 340, event);
    touch("pointerCancel", 180, 340, event);
    touch("pointerUp", 180, 340, event);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "cancel"]);
  });

  it("cancels a desktop drag on Escape", () => {
    const { mouse, onDrag } = setup();

    mouse("pointerDown", 180, 300);
    mouse("pointerMove", 180, 340);

    fireEvent.keyDown(window, { key: "Escape" });

    mouse("pointerUp", 180, 340);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "cancel"]);
  });

  it("cancels an active drag when a second finger touches", () => {
    const { touch, event, onDrag } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerMove", 180, 340, event);
    touch("pointerDown", 220, 340, event, 2);

    touch("pointerUp", 180, 340, event);
    touch("pointerUp", 220, 340, event, 2);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "cancel"]);
  });
});

it("does not start a drag from a Control-click on macOS", () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  const { event, onDrag } = setup();
  const init = { pointerType: "mouse", pointerId: 1, button: 0, ctrlKey: true };

  fireEvent.pointerDown(event, { ...init, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(event, { ...init, clientX: 160, clientY: 160 });
  fireEvent.pointerUp(event, { ...init, clientX: 160, clientY: 160 });

  expect(onDrag).not.toHaveBeenCalled();
});
