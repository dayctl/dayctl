import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDateKey } from "../../shared/calendarDate";
import type { CreateEventInput } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { CalendarScreen } from "./CalendarScreen";
import { getPeriodPages, getVisibleDays, movePeriod } from "./utils/calendarPeriod";
import { CALENDAR_VIEWS } from "./utils/calendarViews";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

const DAY_MS = 86_400_000;

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
});

const event = {
  title: "Review",
  startsAt: localDateTimeToIso("2026-12-07", "09:00"),
  endsAt: localDateTimeToIso("2026-12-07", "10:00"),
};

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

async function renderDay(events: CreateEventInput[] = [event]) {
  const repository = createMemoryEventRepository();

  for (const input of events) {
    await repository.create(input);
  }

  const update = vi.spyOn(repository, "update");

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} />
    </PreferencesProvider>,
  );
  await flush();
  fireEvent.keyDown(window, { key: "d" });

  return { repository, update };
}

const current = <T extends Element>(selector: string) =>
  document.querySelector<T & HTMLElement>(`.time-grid__body [data-pager-current] ${selector}`)!;

function dragTo(minute: number, finish: "pointerUp" | "pointerCancel" | "escape" = "pointerUp") {
  const column = current('[data-gesture="slot"]');
  const source = current('[data-gesture="event"]');

  column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
  document.elementFromPoint = () => column;

  const pointer = (y: number) => ({
    pointerType: "mouse",
    pointerId: 1,
    button: 0,
    clientX: 100,
    clientY: y,
  });

  fireEvent.pointerDown(source, pointer(540));
  fireEvent.pointerMove(source, pointer(minute - 20));

  if (finish === "escape") {
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(source, pointer(minute));
  } else {
    fireEvent[finish](source, pointer(minute));
  }
}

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

describe("event movement", () => {
  it("saves one update from the release position and undoes it", async () => {
    const { repository, update } = await renderDay();

    dragTo(660);
    await flush();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
    expect((await repository.list())[0]).toMatchObject({
      startsAt: localDateTimeToIso("2026-12-07", "11:00"),
      endsAt: localDateTimeToIso("2026-12-07", "12:00"),
    });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await flush();

    expect((await repository.list())[0].startsAt).toBe(event.startsAt);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it.each(["pointerCancel", "escape"] as const)("writes nothing after %s", async (finish) => {
    const { update } = await renderDay();

    dragTo(660, finish);
    await flush();

    expect(update).not.toHaveBeenCalled();
  });

  it("writes nothing for an unchanged move", async () => {
    const { update } = await renderDay();

    dragTo(540);
    await flush();

    expect(update).not.toHaveBeenCalled();
  });

  it("restores the event and reports a failed save", async () => {
    const { update } = await renderDay();
    update.mockRejectedValueOnce(new Error("disk"));

    dragTo(660);
    await flush();

    expect(screen.getByRole("alert").textContent).toContain("unchanged");
    expect(current('[data-gesture="event"]').getAttribute("aria-label")).toContain("09:00");
  });

  it("refuses to undo over a newer change", async () => {
    const { repository, update } = await renderDay();

    dragTo(660);
    await flush();
    fireEvent.click(current('[data-gesture="event"]'));
    fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await flush();

    expect((await repository.list())[0].title).toBe("Renamed");
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("opens the form for a dragged empty range without creating a record", async () => {
    const { repository } = await renderDay([]);
    const column = current('[data-gesture="slot"]');
    column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
    document.elementFromPoint = () => column;
    const mouse = (y: number) => ({
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: 300,
      clientY: y,
    });

    fireEvent.pointerDown(column, mouse(600));
    fireEvent.pointerMove(column, mouse(680));
    fireEvent.pointerUp(column, mouse(680));

    expect(document.activeElement).toBe(screen.getByLabelText("Event title"));
    expect(screen.getByRole("dialog", { name: "New event" }).getAttribute("data-align")).toBe(
      "end",
    );
    expect(current("[data-event-draft]").textContent).toContain("10:00");
    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("10:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("11:30");
    expect(await repository.list()).toEqual([]);
  });

  it("keeps the drag overlay until the gesture ends", async () => {
    const { update } = await renderDay();
    const column = current('[data-gesture="slot"]');
    const source = current('[data-gesture="event"]');

    column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;

    document.elementFromPoint = (_, y) => (y === 540 ? source : column);

    const pointer = (y: number) => ({
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: y,
    });

    fireEvent.pointerDown(source, pointer(540));
    fireEvent.pointerMove(source, pointer(620));

    const overlay = document.querySelector(".calendar-drag-overlay");
    expect(overlay).not.toBeNull();

    fireEvent.pointerMove(source, pointer(640));

    expect(document.querySelector(".calendar-drag-overlay")).toBe(overlay);
    expect(update).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(document.querySelector(".calendar-drag-overlay")).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });
});
