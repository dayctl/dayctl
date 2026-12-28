import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getDateKey } from "../../shared/calendarDate";

import { getPeriodPages, getVisibleDays, movePeriod } from "./utils/calendarPeriod";
import { CALENDAR_VIEWS } from "./utils/calendarViews";

import { event, renderDay, current, prepareTests } from "./CalendarInteractions.testSupport";

const DAY_MS = 86_400_000;

prepareTests();

describe("pager periods", () => {
  it.each(CALENDAR_VIEWS.map(({ value }) => value))(
    "matches the navigation destinations for %s",
    (view) => {
      const date = new Date(2028, 11, 31);
      const pages = getPeriodPages(date, date, view);

      expect(pages.map((page) => page.offset)).toEqual([-1, 0, 1]);
      expect(pages.map((page) => getDateKey(page.selected))).toEqual([
        getDateKey(date),
        getDateKey(date),
        getDateKey(date),
      ]);
      expect(pages[0].anchor).toEqual(movePeriod(date, view, -1));
      expect(pages[2].anchor).toEqual(movePeriod(date, view, 1));
      expect(new Set(pages.map((page) => page.key)).size).toBe(3);
    },
  );

  it("steps calendar days across a daylight saving change", () => {
    const anchor = new Date(2026, 2, 28);
    const next = getPeriodPages(anchor, anchor, "day")[2].anchor;

    expect(getDateKey(next)).toBe("2026-03-29");
    expect(next.getHours()).toBe(0);
    expect(getVisibleDays(next, "week")).toHaveLength(7);
  });
});

describe("calendar pager", () => {
  it("gives header, all-day and body rows exactly one cell per day", async () => {
    await renderDay();
    fireEvent.keyDown(window, { key: "w" });

    for (const row of [".time-grid__header-days", ".time-grid__days"]) {
      expect(document.querySelector(`[data-pager-current] ${row}`)?.children).toHaveLength(7);
    }
    expect(
      document.querySelectorAll('[data-pager-current] .time-grid__all-day [data-gesture="allday"]'),
    ).toHaveLength(7);
  });

  it("mounts three pages and holds the neighbour's real events before navigating", async () => {
    const tomorrow = {
      ...event,
      title: "Tomorrow",
      startsAt: new Date(Date.parse(event.startsAt) + DAY_MS).toISOString(),
      endsAt: new Date(Date.parse(event.endsAt) + DAY_MS).toISOString(),
    };

    await renderDay([event, tomorrow]);

    const pages = document.querySelectorAll(".time-grid__body .calendar-pager__page");
    const scroll = document.querySelector<HTMLElement>(".time-grid__scroll")!;

    expect(pages).toHaveLength(3);
    expect(pages[2].textContent).toContain("Tomorrow");
    expect(pages[2].hasAttribute("inert")).toBe(true);

    scroll.scrollTop = 896;
    fireEvent.click(screen.getByRole("button", { name: "Next period" }));

    expect(document.querySelectorAll(".time-grid__body .calendar-pager__page")).toHaveLength(3);
    expect(document.querySelector(".time-grid__scroll")).toBe(scroll);
    expect(scroll.scrollTop).toBe(896);
  });
});

describe("neighbour periods", () => {
  it.each([
    ["w", 7, ".time-grid__body"],
    ["g3", 3, ".time-grid__body"],
    ["m", 31, ".calendar-pager"],
  ])("hold real events before navigating with key %s", async (key, offsetDays, root) => {
    await renderDay([
      {
        ...event,
        title: "Neighbour",
        startsAt: new Date(Date.parse(event.startsAt) + offsetDays * DAY_MS).toISOString(),
        endsAt: new Date(Date.parse(event.endsAt) + offsetDays * DAY_MS).toISOString(),
      },
    ]);
    for (const part of key) {
      fireEvent.keyDown(window, { key: part });
    }

    const pages = document.querySelectorAll(`${root} .calendar-pager__page`);

    expect(pages).toHaveLength(3);
    expect(pages[2].textContent).toContain("Neighbour");
  });
});

describe("auto-scroll", () => {
  it("keeps scrolling and updating the preview while the pointer rests at the edge", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    vi.stubGlobal("cancelAnimationFrame", () => {});
    await renderDay();

    const column = current('[data-gesture="slot"]');
    const source = current('[data-gesture="event"]');
    const scroll = document.querySelector<HTMLElement>(".time-grid__scroll")!;
    scroll.getBoundingClientRect = () => ({ top: 0, bottom: 700 }) as DOMRect;
    column.getBoundingClientRect = () => ({ top: -scroll.scrollTop, height: 1440 }) as DOMRect;
    document.elementFromPoint = () => column;
    const mouse = (y: number) => ({ pointerType: "mouse", pointerId: 1, button: 0, clientY: y });
    scroll.scrollTop = 0;

    fireEvent.pointerDown(source, mouse(540));
    fireEvent.pointerMove(source, mouse(699));
    const preview = () => document.querySelector(".time-grid__drag-preview")?.textContent;
    const before = preview();

    for (let step = 0; step < 10; step++) {
      act(() => frames.shift()?.((step + 1) * 16));
    }

    expect(scroll.scrollTop).toBeGreaterThan(60);
    expect(preview()).not.toBe(before);
    fireEvent.keyDown(window, { key: "Escape" });
  });
});
