// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  clipGridInterval,
  getGridDuration,
  getGridIntervalStyle,
  getGridMinute,
  getGridPercent,
  getGridPosition,
  getSlotMinute,
  isGridMinuteVisible,
  readGridRange,
  snapGridMinute,
} from "./timeGridGeometry";
import { moveCursor } from "./calendarCursor";

const range = {
  startMinute: 480,
  endMinute: 1200,
};

describe("visible time grid range", () => {
  it("calculates the visible duration", () => {
    expect(getGridDuration(range)).toBe(720);
  });

  it("starts at the configured hour", () => {
    expect(getGridPosition(480, range)).toBe("0%");
  });

  it("ends at the configured hour", () => {
    expect(getGridPosition(1200, range)).toBe("100%");
  });

  it("calculates duration separately from position", () => {
    expect(getGridPercent(360, range)).toBe("50%");
  });

  it("maps pointer coordinates to absolute minutes", () => {
    const bounds = { top: 100, height: 768 };

    expect(getGridMinute(bounds, 100, range)).toBe(480);
    expect(getGridMinute(bounds, 484, range)).toBe(840);
    expect(getGridMinute(bounds, 868, range)).toBe(1200);
  });

  it("clamps slots to the visible range", () => {
    expect(snapGridMinute(0, "floor", range)).toBe(480);
    expect(snapGridMinute(1440, "floor", range)).toBe(1185);
  });

  it("clips an event starting before visible hours", () => {
    expect(clipGridInterval(360, 600, range)).toEqual({
      startMinute: 480,
      endMinute: 600,
      clippedStart: true,
      clippedEnd: false,
    });
  });

  it("clips an event ending after visible hours", () => {
    expect(clipGridInterval(1080, 1320, range)).toEqual({
      startMinute: 1080,
      endMinute: 1200,
      clippedStart: false,
      clippedEnd: true,
    });
  });

  it("excludes events fully outside visible hours", () => {
    expect(clipGridInterval(120, 240, range)).toBeNull();
    expect(clipGridInterval(1200, 1320, range)).toBeNull();
  });

  it("clips an event spanning the entire visible range", () => {
    expect(getGridIntervalStyle(0, 1440, range)).toEqual({
      top: "0%",
      height: "100%",
    });
  });

  it("calculates styles for a visible event", () => {
    expect(getGridIntervalStyle(660, 840, range)).toEqual({
      top: "25%",
      height: "25%",
    });
  });

  it("uses an exclusive upper visibility boundary", () => {
    expect(isGridMinuteVisible(479, range)).toBe(false);
    expect(isGridMinuteVisible(480, range)).toBe(true);
    expect(isGridMinuteVisible(1199, range)).toBe(true);
    expect(isGridMinuteVisible(1200, range)).toBe(false);
  });

  it("reads the rendered column range", () => {
    const column = document.createElement("div");

    column.dataset.gridStart = "480";
    column.dataset.gridEnd = "1200";

    expect(readGridRange(column)).toEqual(range);
  });

  it("uses the effective rendered range for pointer geometry", () => {
    const column = document.createElement("div");
    column.dataset.gridStart = "0";
    column.dataset.gridEnd = "1440";
    column.getBoundingClientRect = () => ({ top: 100, height: 1440 }) as DOMRect;

    expect(getSlotMinute(column, 100 + 7 * 60)).toBe(420);
  });

  it("falls back to the full day for invalid column data", () => {
    const column = document.createElement("div");

    column.dataset.gridStart = "1200";
    column.dataset.gridEnd = "480";

    expect(readGridRange(column)).toEqual({
      startMinute: 0,
      endMinute: 1440,
    });
  });
});

describe("visible hours cursor navigation", () => {
  const date = new Date(2026, 11, 6);
  const cursor = { date, minute: 540 };

  it("moves to the first visible slot", () => {
    expect(moveCursor(cursor, { kind: "edge", edge: "first" }, "time", range).minute).toBe(480);
  });

  it("moves to the last visible slot", () => {
    expect(moveCursor(cursor, { kind: "edge", edge: "last" }, "time", range).minute).toBe(1185);
  });

  it("does not move before the first visible slot", () => {
    expect(
      moveCursor({ date, minute: 480 }, { kind: "vertical", steps: -1 }, "time", range).minute,
    ).toBe(480);
  });

  it("does not move beyond the last visible slot", () => {
    expect(
      moveCursor({ date, minute: 1185 }, { kind: "vertical", steps: 1 }, "time", range).minute,
    ).toBe(1185);
  });
});
