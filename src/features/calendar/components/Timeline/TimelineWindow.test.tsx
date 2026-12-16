import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { CalendarEvent } from "../../../events/event.types";
import { Timeline } from "./Timeline";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const events = (count: number, offset = 0): CalendarEvent[] =>
  Array.from({ length: count }, (_, index) => {
    const day = 5 + Math.floor((index + offset) / 10);
    const hour = 8 + ((index + offset) % 10);

    return {
      id: `event-${index + offset}`,
      title: `Event ${index + offset}`,
      startsAt: new Date(2026, 0, day, hour).toISOString(),
      endsAt: new Date(2026, 0, day, hour, 45).toISOString(),
    };
  });

function renderTimeline(list: CalendarEvent[], selectedEventId: string | null = null) {
  const onSelectEvent = vi.fn();
  const view = (items: CalendarEvent[], selected = selectedEventId) => (
    <div style={{ overflowY: "auto" }}>
      <Timeline
        selectedDate={new Date(2026, 0, 5)}
        events={items}
        selectedEventId={selected}
        onSelectEvent={onSelectEvent}
      />
    </div>
  );
  const result = render(view(list));

  return {
    ...result,
    onSelectEvent,
    update: (items: CalendarEvent[], selected?: string | null) =>
      result.rerender(view(items, selected)),
  };
}

const mounted = () =>
  [...document.querySelectorAll("[data-timeline-event]")].map((node) =>
    node.getAttribute("data-timeline-event"),
  );

it("renders every row of a small list", () => {
  renderTimeline(events(40));

  expect(mounted()).toHaveLength(40);
});

it("mounts a bounded number of rows for a large list and keeps all events in the data", () => {
  renderTimeline(events(400));

  expect(mounted().length).toBeGreaterThan(5);
  expect(mounted().length).toBeLessThan(60);
  expect(mounted()[0]).toBe("event-0");
  expect(screen.getAllByRole("heading", { level: 3 }).length).toBeLessThan(10);
});

it("keeps the selected row mounted when it is far outside the window", () => {
  renderTimeline(events(400), "event-399");

  expect(mounted()).toContain("event-399");
  expect(mounted().length).toBeLessThan(60);
});

it("selects rows through the same callback", () => {
  const { onSelectEvent } = renderTimeline(events(400));

  fireEvent.click(document.querySelector("[data-timeline-event]")!);

  expect(onSelectEvent).toHaveBeenCalledWith(
    expect.objectContaining({ id: "event-0" }),
    expect.any(Date),
  );
});

it("moves focus across the window boundary with Tab and Shift+Tab", () => {
  renderTimeline(events(400));
  const last = mounted()[mounted().length - 1]!;
  const lastRow = document.querySelector<HTMLElement>(`[data-timeline-event="${last}"]`)!;

  lastRow.focus();
  expect(fireEvent.keyDown(lastRow, { key: "Tab" })).toBe(false);

  const next = `event-${Number(last.replace("event-", "")) + 1}`;

  expect(document.activeElement?.getAttribute("data-timeline-event")).toBe(next);

  const nextRow = document.activeElement as HTMLElement;

  expect(fireEvent.keyDown(nextRow, { key: "Tab", shiftKey: true })).toBe(true);
});

it("keeps the mounted count bounded when later events are appended", () => {
  const { update } = renderTimeline(events(300));

  act(() => update([...events(300), ...events(200, 300)]));

  expect(mounted().length).toBeLessThan(60);
  expect(mounted()[0]).toBe("event-0");
});

it("shows the empty state without a window", () => {
  renderTimeline([]);

  expect(screen.getByText("No upcoming events")).toBeTruthy();
});

it("mounts fewer rows when measured rows are taller", () => {
  const callbacks: ResizeObserverCallback[] = [];

  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  renderTimeline(events(400));
  const before = mounted().length;

  act(() => {
    for (const callback of callbacks) {
      const entries = [...document.querySelectorAll("[data-timeline-event]")].map((node) => ({
        target: node.parentElement,
        borderBoxSize: [{ blockSize: 240 }],
        contentRect: { height: 240 },
      }));

      callback(entries as unknown as ResizeObserverEntry[], {} as ResizeObserver);
    }
  });

  expect(mounted().length).toBeLessThan(before);
});
