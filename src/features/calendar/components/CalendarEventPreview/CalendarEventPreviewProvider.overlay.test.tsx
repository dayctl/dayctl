import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";

import { EventPreviewSuppressedContext, useEventPreview } from "../../context/eventPreviewContext";
import { CalendarEventPreviewProvider } from "./CalendarEventPreviewProvider";
import { event, view, wait, preview, hover } from "./CalendarEventPreviewProvider.testSupport";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    new DOMRect(),
  ] as unknown as DOMRectList);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the event preview while details or the editor are open", () => {
  function overlayView(open: boolean) {
    return (
      <EventPreviewSuppressedContext.Provider value={open}>
        {view([event])}
      </EventPreviewSuppressedContext.Provider>
    );
  }

  const focus = () => fireEvent.focus(screen.getByRole("button", { name: "chip" }));

  it.each([
    ["before the delay ends", 200],
    ["after it is shown", 450],
  ])("is removed when they open %s and does not come back", (_, elapsed) => {
    const { rerender } = render(overlayView(false));
    hover();
    wait(elapsed);

    rerender(overlayView(true));
    hover();
    wait(1000);
    expect(preview()).toBeNull();

    rerender(overlayView(false));
    wait(1000);
    expect(preview()).toBeNull();
  });

  it("does not open for focus restored after closing, until the person acts again", () => {
    function FocusChip() {
      const controller = useEventPreview()!;
      return (
        <button
          type="button"
          onFocus={(focused) =>
            controller.request({ event, anchor: focused.currentTarget }, "focus")
          }
        >
          chip
        </button>
      );
    }
    const tree = (open: boolean) => (
      <PreferencesProvider>
        <EventPreviewSuppressedContext.Provider value={open}>
          <CalendarEventPreviewProvider events={[event]} disabled={false} resetKey="week">
            <div data-pager-current>
              <FocusChip />
            </div>
          </CalendarEventPreviewProvider>
        </EventPreviewSuppressedContext.Provider>
      </PreferencesProvider>
    );
    const { rerender } = render(tree(true));
    fireEvent.keyDown(document, { key: "Escape" });
    rerender(tree(false));

    focus();
    wait(1000);
    expect(preview()).toBeNull();

    fireEvent.keyDown(document, { key: "Tab" });
    focus();
    wait(450);
    expect(preview()).not.toBeNull();
  });
});
