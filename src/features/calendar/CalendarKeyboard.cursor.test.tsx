import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

import { flush, setup, press, selectedDay, prepareTests } from "./CalendarKeyboard.testSupport";

const selectedCalendarDate = () =>
  document.querySelector<HTMLElement>('[data-pager-current] [data-selected="true"][data-date]')
    ?.dataset.date;

const cursorMinute = () => {
  const top = document.querySelector<HTMLElement>("[data-pager-current] .time-grid__cursor")?.style
    .top;

  return top === undefined ? null : Math.round(parseFloat(top) * 14.4);
};

prepareTests();

describe("cursor motions", () => {
  it("formats cursor time from the 12-hour preference", async () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ version: 1, timeFormat: "12h" }),
    );
    await setup();

    expect(document.querySelector(".time-grid__cursor")?.textContent).toBe("9:00 AM");
  });

  it("moves by days with counts and across a year boundary", async () => {
    await setup();
    press(":");
    fireEvent.change(screen.getByLabelText("Calendar command"), {
      target: { value: "goto 2026-12-30" },
    });
    fireEvent.keyDown(screen.getByLabelText("Calendar command"), { key: "Enter" });

    press("3l");
    expect(selectedDay()).toBe("2027-01-02");
    press("2h");
    expect(selectedDay()).toBe("2026-12-31");
  });

  it("moves in 15-minute slots, jumps to the edges and keeps the scroll position", async () => {
    await setup();
    const scroll = document.querySelector<HTMLElement>(".time-grid__scroll")!;
    scroll.scrollTop = 320;

    expect(cursorMinute()).toBe(540);
    expect(document.querySelector(".time-grid__cursor")?.textContent).toBe("09:00");
    press("4j");
    expect(cursorMinute()).toBe(600);
    press("k");
    expect(cursorMinute()).toBe(585);
    press("0");
    expect(cursorMinute()).toBe(0);
    press("$");
    expect(cursorMinute()).toBe(1425);
    expect(scroll.scrollTop).toBe(320);
  });

  it("moves a week at a time with j and k in Month and ignores slot jumps", async () => {
    await setup([], "m");

    press("j");
    expect(
      document
        .querySelector('[data-pager-current] [data-selected="true"]')
        ?.getAttribute("data-date"),
    ).toBe("2026-12-14");
    press("0");
    press("2k");
    expect(
      document
        .querySelector('[data-pager-current] [data-selected="true"]')
        ?.getAttribute("data-date"),
    ).toBe("2026-11-30");
  });

  it("pages whole periods, months and custom day views without skipping dates", async () => {
    await setup([], "g3");

    press("]");
    expect(selectedDay()).toBe("2026-12-10");
    press("2]");
    expect(selectedDay()).toBe("2026-12-16");
    press("L");
    expect(selectedDay()).toBe("2027-01-16");
    press("2H");
    expect(selectedDay()).toBe("2026-11-16");
  });

  it("goes to today, the start and the end of the month", async () => {
    await setup();

    press("gg");
    expect(selectedDay()).toBe("2026-12-01");
    press("G");
    expect(selectedDay()).toBe("2026-12-31");
    press("t");
    expect(selectedDay()).toBe("2026-12-07");
  });

  it("runs a counted motion once", async () => {
    await setup();
    const frames = vi.fn();
    const observer = new MutationObserver(frames);
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-selected"],
    });

    press("9l");
    await flush();

    expect(selectedDay()).toBe("2026-12-16");
    observer.disconnect();
  });
});

describe("calendar wheel navigation", () => {
  it.each(["d", "g3", "w", "m"])(
    "keeps %s view between periods after a short wheel",
    async (view) => {
      await setup([], view);
      const root = document.querySelector<HTMLElement>(".calendar-gestures")!;
      const scroll = document.querySelector<HTMLElement>(".time-grid__scroll");
      const selected = selectedCalendarDate();
      if (scroll) scroll.scrollTop = 320;

      fireEvent.wheel(root, { deltaX: 120 });
      await act(async () => new Promise<void>((resolve) => setTimeout(resolve, 150)));

      expect(selectedCalendarDate()).toBe(selected);
      expect(root.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe(
        "translate3d(-120px, 0px, 0px)",
      );
      if (scroll) expect(scroll.scrollTop).toBe(320);
    },
  );
});

it("starts the cursor at the current time and returns it there with Today", () => {
  vi.setSystemTime(new Date(2026, 11, 7, 14, 37));
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  const label = () => document.querySelector(".time-grid__cursor-label")?.textContent;

  fireEvent.keyDown(window, { key: "w" });
  expect(label()).toBe("14:30");
  fireEvent.keyDown(window, { key: "k" });
  expect(label()).toBe("14:15");

  vi.setSystemTime(new Date(2026, 11, 7, 16, 5));
  fireEvent.keyDown(window, { key: "t" });
  expect(label()).toBe("16:00");
});
