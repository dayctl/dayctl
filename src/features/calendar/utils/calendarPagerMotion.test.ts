import { describe, expect, it } from "vitest";

import { decideGesture } from "./calendarGestureMachine";
import { getSettleDuration, getSwipeDirection } from "./calendarPagerMotion";

describe("getSwipeDirection", () => {
  it("returns a short slow swipe to the current page", () => {
    expect(getSwipeDirection(-80, -0.1, 390)).toBe(0);
  });

  it("completes a long slow swipe and a fast flick", () => {
    expect(getSwipeDirection(-160, -0.1, 390)).toBe(1);
    expect(getSwipeDirection(40, 0.8, 390)).toBe(-1);
  });

  it("cancels when the finger reverses before release", () => {
    expect(getSwipeDirection(-200, 0.8, 390)).toBe(0);
  });

  it("keeps settling between 160 and 220 ms", () => {
    expect(getSettleDuration(10, 3)).toBe(160);
    expect(getSettleDuration(390, 0)).toBe(220);
  });
});

describe("decideGesture", () => {
  const touch = { pointerType: "touch", armed: false, manipulable: true, immediate: false };

  it("leaves vertical movement before a long press to native scrolling", () => {
    expect(decideGesture({ ...touch, dx: 4, dy: 30 })).toBe("abandon");
  });

  it("pages on horizontal movement before a long press, even from an event", () => {
    expect(decideGesture({ ...touch, dx: 30, dy: 4 })).toBe("swipe");
  });

  it("manipulates after a long press, from a handle, or with a mouse", () => {
    expect(decideGesture({ ...touch, armed: true, dx: 30, dy: 0 })).toBe("manipulate");
    expect(decideGesture({ ...touch, immediate: true, dx: 0, dy: 30 })).toBe("manipulate");
    expect(decideGesture({ ...touch, pointerType: "mouse", dx: 6, dy: 0 })).toBe("manipulate");
  });
});
