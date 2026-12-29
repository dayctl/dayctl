// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";

import { afterEach, describe, expect, it } from "vitest";

import { useCalendarNavigation } from "./useCalendarNavigation";

afterEach(cleanup);

describe("useCalendarNavigation", () => {
  function setup() {
    const hook = renderHook(() => useCalendarNavigation());

    act(() => {
      hook.result.current.setSelectedDate(new Date(2026, 11, 4));
    });

    return hook;
  }

  it("defaults to month view", () => {
    const { result } = setup();

    expect(result.current.view).toBe("month");
  });

  it("changes view through a command", () => {
    const { result } = setup();

    act(() => {
      result.current.commands["calendar.view.week"]?.execute();
    });

    expect(result.current.view).toBe("week");
  });

  it("moves by one month in month view", () => {
    const { result } = setup();

    act(() => {
      result.current.commands["calendar.nextPeriod"]?.execute();
    });

    expect(result.current.selectedDate).toEqual(new Date(2027, 0, 4));
  });

  it("moves by seven days in week view", () => {
    const { result } = setup();

    act(() => {
      result.current.setView("week");
    });

    act(() => {
      result.current.commands["calendar.nextPeriod"]?.execute();
    });

    expect(result.current.selectedDate).toEqual(new Date(2026, 11, 11));
  });

  it("moves by one day in day view", () => {
    const { result } = setup();

    act(() => {
      result.current.setView("day");
    });

    act(() => {
      result.current.commands["calendar.previousPeriod"]?.execute();
    });

    expect(result.current.selectedDate).toEqual(new Date(2026, 11, 3));
  });

  it("advances a custom view by exactly the displayed period", () => {
    const { result } = setup();

    act(() => {
      result.current.setView(3);
      result.current.setSelectedDate(new Date(2026, 11, 7));
    });

    act(() => {
      result.current.selectVisibleDate(new Date(2026, 11, 9));
    });

    expect(result.current.anchorDate).toEqual(new Date(2026, 11, 7));

    act(() => {
      result.current.commands["calendar.nextPeriod"]?.execute();
    });

    expect(result.current.anchorDate).toEqual(new Date(2026, 11, 10));
    expect(result.current.selectedDate).toEqual(new Date(2026, 11, 12));

    act(() => {
      result.current.commands["calendar.previousPeriod"]?.execute();
    });

    expect(result.current.anchorDate).toEqual(new Date(2026, 11, 7));
  });

  it("does not move the month anchor when selecting an adjacent-month day visible in the grid", () => {
    const { result } = setup();

    act(() => {
      result.current.setSelectedDate(new Date(2026, 11, 4));
    });

    const anchorBefore = result.current.anchorDate;

    act(() => {
      result.current.selectVisibleDate(new Date(2026, 11, 28));
    });

    expect(result.current.anchorDate).toEqual(anchorBefore);
    expect(result.current.selectedDate).toEqual(new Date(2026, 11, 28));
  });

  it("moves the month anchor when selecting a day outside the rendered grid", () => {
    const { result } = setup();

    act(() => {
      result.current.setSelectedDate(new Date(2026, 11, 4));
    });

    act(() => {
      result.current.selectVisibleDate(new Date(2027, 1, 15));
    });

    expect(result.current.anchorDate).toEqual(new Date(2027, 1, 15));
    expect(result.current.selectedDate).toEqual(new Date(2027, 1, 15));
  });
});
