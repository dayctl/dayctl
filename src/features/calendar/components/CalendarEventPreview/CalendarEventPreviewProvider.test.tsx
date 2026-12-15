import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import type { CalendarEvent } from "../../../events/event.types";
import { EventPreviewSuppressedContext, useEventPreview } from "../../context/eventPreviewContext";
import { CalendarEventPreviewProvider } from "./CalendarEventPreviewProvider";

const event: CalendarEvent = {
  id: "a",
  title: "Review",
  startsAt: "2026-12-08T09:00:00.000Z",
  endsAt: "2026-12-08T10:00:00.000Z",
};

function Chip() {
  const preview = useEventPreview()!;

  return (
    <button
      type="button"
      onPointerEnter={(pointer) => preview.request({ event, anchor: pointer.currentTarget })}
      onPointerLeave={preview.leave}
    >
      chip
    </button>
  );
}

function view(events: CalendarEvent[], resetKey = "week", disabled = false) {
  return (
    <PreferencesProvider>
      <CalendarEventPreviewProvider events={events} disabled={disabled} resetKey={resetKey}>
        <div data-pager-current>
          <Chip />
        </div>
      </CalendarEventPreviewProvider>
    </PreferencesProvider>
  );
}

const wait = (milliseconds: number) => {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
};
const preview = () => document.querySelector("[data-event-hover-preview]");
const hover = () => fireEvent.pointerEnter(screen.getByRole("button", { name: "chip" }));
const leave = () => fireEvent.pointerLeave(screen.getByRole("button", { name: "chip" }));

function open() {
  const rendered = render(view([event]));
  hover();
  wait(450);
  expect(preview()?.textContent).toContain("Review");
  return rendered;
}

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

describe("the event preview", () => {
  it.each([
    ["is removed", []],
    ["changes", [{ ...event, title: "Renamed" }]],
  ])("closes when its event %s", (_name, events) => {
    const { rerender } = open();

    rerender(view(events));

    expect(preview()).toBeNull();
  });

  it.each([["inert", (page: Element) => page.setAttribute("inert", "")]])(
    "does not anchor to a chip when its page is %s",
    (_, leaveScreen) => {
      render(view([event]));
      leaveScreen(document.querySelector("[data-pager-current]")!);

      hover();
      wait(450);

      expect(preview()).toBeNull();
    },
  );

  it("can anchor to an interactive adjacent page", () => {
    render(view([event]));
    const page = document.querySelector("[data-pager-current]")!;
    page.removeAttribute("data-pager-current");
    page.removeAttribute("inert");

    hover();
    wait(450);

    expect(preview()?.textContent).toContain("Review");
  });

  it("does not open for an event removed before the delay ends", () => {
    const { rerender } = render(view([event]));
    hover();

    rerender(view([]));
    wait(450);

    expect(preview()).toBeNull();
  });

  it("closes after the pointer leaves even if it keeps moving elsewhere", () => {
    open();

    leave();
    wait(100);
    leave();
    wait(20);

    expect(preview()).toBeNull();
  });

  it("stays while the pointer moves from the event into it", () => {
    open();

    leave();
    wait(60);
    fireEvent.pointerEnter(preview()!);
    wait(500);

    expect(preview()).not.toBeNull();
  });

  it.each([
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["scrolling", () => fireEvent.scroll(document)],
    ["window blur", () => fireEvent.blur(window)],
    ["a press elsewhere", () => fireEvent.pointerDown(document.body)],
  ])("closes on %s", (_name, interrupt) => {
    open();

    interrupt();

    expect(preview()).toBeNull();
  });

  it.each([
    ["the period changes", "next-week", false],
    ["a gesture starts", "week", true],
  ])("closes when %s", (_name, resetKey, disabled) => {
    const { rerender } = open();

    rerender(view([event], resetKey, disabled));

    expect(preview()).toBeNull();
  });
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
