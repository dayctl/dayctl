import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { CalendarEvent } from "../../../events/event.types";
import { Timeline } from "./Timeline";

type Callback = (entries: ResizeObserverEntry[]) => void;

let callbacks: Callback[];
let disconnected: number;
let frames: FrameRequestCallback[];

beforeEach(() => {
  callbacks = [];
  disconnected = 0;
  frames = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: Callback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        disconnected += 1;
      }
    },
  );
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const events = (count: number): CalendarEvent[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `event-${index}`,
    title: `Event ${index}`,
    startsAt: new Date(2026, 0, 5 + Math.floor(index / 10), 8 + (index % 10)).toISOString(),
    endsAt: new Date(2026, 0, 5 + Math.floor(index / 10), 8 + (index % 10), 45).toISOString(),
  }));

function setup(list: CalendarEvent[], selectedEventId: string | null = null) {
  const view = (items: CalendarEvent[]) => (
    <div data-testid="scroll" style={{ overflowY: "auto" }}>
      <Timeline
        selectedDate={new Date(2026, 0, 5)}
        events={items}
        selectedEventId={selectedEventId}
        onSelectEvent={vi.fn()}
      />
    </div>
  );
  const result = render(view(list));
  const scroll = result.getByTestId("scroll");
  const container = document.querySelector<HTMLElement>(".timeline > div")!;

  Object.defineProperty(scroll, "clientHeight", { configurable: true, value: 500 });
  scroll.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
  container.getBoundingClientRect = () => ({ top: -scroll.scrollTop }) as DOMRect;

  return {
    ...result,
    scroll,
    container,
    update: (items: CalendarEvent[]) => result.rerender(view(items)),
  };
}

function flushFrames() {
  act(() => {
    const pending = frames;

    frames = [];
    pending.forEach((callback) => callback(0));
  });
}

const row = (key: string) =>
  document.querySelector(`[data-timeline-event="${key}"]`)?.closest("li");

function measure(target: Element, height: number) {
  act(() => {
    for (const callback of callbacks) {
      callback([
        {
          target,
          contentRect: { height } as DOMRectReadOnly,
          borderBoxSize: [{ blockSize: height, inlineSize: 0 }],
        } as unknown as ResizeObserverEntry,
      ]);
    }
  });
}

it("keeps the first visible row in place when a preceding row grows", () => {
  const { scroll } = setup(events(400));

  scroll.scrollTop = 3000;
  scroll.dispatchEvent(new Event("scroll"));
  flushFrames();

  const above = [...document.querySelectorAll<HTMLElement>("li")].find(
    (node) =>
      Number.parseFloat(node.style.top) +
        Number.parseFloat(node.closest<HTMLElement>("section")!.style.top) <
      2900,
  );
  const before = scroll.scrollTop;

  expect(above).toBeDefined();

  measure(above!, 300);

  expect(scroll.scrollTop).toBeGreaterThan(before);
});

it("ignores a delayed measurement from a row that is no longer mounted", () => {
  const { scroll, container } = setup(events(400));
  const detached = document.createElement("li");
  const height = container.style.height;

  scroll.scrollTop = 6000;
  scroll.dispatchEvent(new Event("scroll"));
  flushFrames();
  measure(detached, 900);

  expect(container.style.height).toBe(height);
  expect(scroll.scrollTop).toBe(6000);
});

it("moves focus to a neighbouring row when the focused event is removed", () => {
  const list = events(400);
  const { update } = setup(list);

  act(() => row("event-3")?.querySelector<HTMLElement>("[data-timeline-event]")?.focus());
  expect(document.activeElement?.getAttribute("data-timeline-event")).toBe("event-3");

  update(list.filter((event) => event.id !== "event-3"));

  expect(document.activeElement).not.toBe(document.body);
  expect(document.activeElement?.getAttribute("data-timeline-event")).toBe("event-4");
});

it("disconnects its observers when unmounted", () => {
  const { unmount } = setup(events(400));

  unmount();

  expect(disconnected).toBeGreaterThanOrEqual(1);
});

it("keeps the scroll position when later occurrences are appended", () => {
  const { scroll, update } = setup(events(400));

  scroll.scrollTop = 3000;
  scroll.dispatchEvent(new Event("scroll"));
  flushFrames();
  update(events(520));
  flushFrames();

  expect(scroll.scrollTop).toBe(3000);
  expect(document.querySelectorAll("[data-timeline-event]").length).toBeLessThan(60);
});
