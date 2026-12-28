import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  event,
  view,
  wait,
  preview,
  hover,
  open,
} from "./CalendarEventPreviewProvider.testSupport";

const leave = () => fireEvent.pointerLeave(screen.getByRole("button", { name: "chip" }));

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
