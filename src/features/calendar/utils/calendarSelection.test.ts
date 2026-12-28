import { describe, expect, it } from "vitest";
import { DEFAULT_REPEAT } from "../../events/utils/recurrenceForm";

import {
  getAllDaySegment,
  getAllDaySelection,
  getSelectionSegment,
  getSlotSelection,
  getTimedSelection,
  isSameSelection,
  isValidSelection,
  shiftTimePoint,
} from "./calendarSelection";
import { selectionFromForm } from "./calendarSelectionDraft";
import { selectionToDraft } from "./calendarSelectionDraft";

const point = (date: string, minute: number) => ({ date, minute });

const gapDate = ["2027-03-14", "2027-03-28"].find(
  (date) => new Date(`${date}T02:30`).getHours() !== 2,
);

describe("timed selection", () => {
  it("snaps and includes the final slot within one day", () => {
    expect(getTimedSelection(point("2026-12-07", 620), point("2026-12-07", 551))).toEqual({
      kind: "timed",
      start: point("2026-12-07", 540),
      end: point("2026-12-07", 630),
    });
  });

  it("builds the same chronological range in either direction", () => {
    const forward = getTimedSelection(point("2026-12-07", 600), point("2026-12-09", 840));
    const backward = getTimedSelection(point("2026-12-09", 840), point("2026-12-07", 600));

    expect(forward).toEqual({
      kind: "timed",
      start: point("2026-12-07", 600),
      end: point("2026-12-09", 855),
    });
    expect(backward).toEqual(forward);
  });

  it("normalises the end at midnight to 00:00 of the next day", () => {
    expect(getTimedSelection(point("2026-12-31", 1425), point("2026-12-31", 1430))).toEqual({
      kind: "timed",
      start: point("2026-12-31", 1425),
      end: point("2027-01-01", 0),
    });
  });

  it("rolls over leap days and years", () => {
    expect(shiftTimePoint(point("2028-02-28", 1430), 30)).toEqual(point("2028-02-29", 20));
    expect(shiftTimePoint(point("2028-12-31", 1439), 2)).toEqual(point("2029-01-01", 1));
    expect(shiftTimePoint(point("2027-03-01", 10), -20)).toEqual(point("2027-02-28", 1430));
  });

  it("rejects non-finite minutes", () => {
    expect(getTimedSelection(point("2026-12-07", Number.NaN), point("2026-12-07", 60))).toBeNull();
  });

  it("makes an hour-long slot selection", () => {
    expect(getSlotSelection("2026-12-07", 540).end).toEqual(point("2026-12-07", 600));
  });
});

describe("selection segments", () => {
  const selection = getTimedSelection(point("2026-12-07", 600), point("2026-12-09", 840))!;

  it("covers each visible day with its own window", () => {
    expect(getSelectionSegment(selection, "2026-12-06")).toBeNull();
    expect(getSelectionSegment(selection, "2026-12-07")).toEqual({
      minute: 600,
      endMinute: 1440,
      first: true,
      last: false,
    });
    expect(getSelectionSegment(selection, "2026-12-08")).toEqual({
      minute: 0,
      endMinute: 1440,
      first: false,
      last: false,
    });
    expect(getSelectionSegment(selection, "2026-12-09")).toEqual({
      minute: 0,
      endMinute: 855,
      first: false,
      last: true,
    });
    expect(getSelectionSegment(selection, "2026-12-10")).toBeNull();
  });

  it("does not draw a segment on the day that starts at the exclusive end", () => {
    const overnight = getTimedSelection(point("2026-12-07", 1425), point("2026-12-07", 1425))!;

    expect(getSelectionSegment(overnight, "2026-12-07")).toMatchObject({
      endMinute: 1440,
      last: true,
    });
    expect(getSelectionSegment(overnight, "2026-12-08")).toBeNull();
  });
});

describe("all-day selection", () => {
  it("is inclusive on screen and exclusive in storage, in either direction", () => {
    const selection = getAllDaySelection("2026-12-09", "2026-12-07");

    expect(selection).toEqual({
      kind: "all-day",
      startDate: "2026-12-07",
      endDateExclusive: "2026-12-10",
    });
    expect(getAllDaySegment(selection, "2026-12-09")).toEqual({ first: false, last: true });
    expect(getAllDaySegment(selection, "2026-12-10")).toBeNull();
    expect(selectionToDraft(selection)).toMatchObject({ allDay: true });
    expect(selectionToDraft(selection).endDate.getDate()).toBe(9);
  });

  it("crosses month and year boundaries", () => {
    expect(getAllDaySelection("2026-12-30", "2027-01-02").endDateExclusive).toBe("2027-01-03");
  });
});

describe("selection validity", () => {
  it("accepts a normal range and rejects malformed ones", () => {
    const valid = getTimedSelection(point("2026-12-07", 600), point("2026-12-08", 600))!;

    expect(isValidSelection(valid)).toBe(true);
    expect(isValidSelection({ ...valid, end: point("2026-12-07", 600) })).toBe(false);
    expect(isValidSelection({ ...valid, start: point("2026-02-31", 0) })).toBe(false);
    expect(isValidSelection({ ...valid, end: point("2026-12-08", Number.POSITIVE_INFINITY) })).toBe(
      false,
    );
    expect(
      isValidSelection({
        kind: "all-day",
        startDate: "2026-12-07",
        endDateExclusive: "2026-12-07",
      }),
    ).toBe(false);
  });

  it.runIf(gapDate)("rejects a boundary inside a daylight saving gap", () => {
    expect(
      isValidSelection({ kind: "timed", start: point(gapDate!, 150), end: point(gapDate!, 180) }),
    ).toBe(false);
  });

  it("compares selections by value", () => {
    const a = getAllDaySelection("2026-12-07", "2026-12-08");

    expect(isSameSelection(a, getAllDaySelection("2026-12-08", "2026-12-07"))).toBe(true);
    expect(isSameSelection(a, getAllDaySelection("2026-12-07", "2026-12-09"))).toBe(false);
    expect(isSameSelection(a, null)).toBe(false);
    expect(isSameSelection(null, null)).toBe(true);
  });
});

describe("editor handoff", () => {
  const form = {
    calendarId: "local-personal",
    title: "",
    allDay: false,
    date: "2026-12-07",
    startTime: "10:00",
    endDate: "2026-12-09",
    endTime: "14:15",
    location: "",
    description: "",
    repeat: DEFAULT_REPEAT,
    reminders: [],
    remindersSynced: false,
  };

  it("round-trips a timed selection through the editor values", () => {
    const selection = getTimedSelection(point("2026-12-07", 600), point("2026-12-09", 840))!;
    const draft = selectionToDraft(selection);

    expect(draft).toMatchObject({ startTime: "10:00", endTime: "14:15" });
    expect(selectionFromForm(form)).toEqual(selection);
  });

  it("returns nothing for invalid form values", () => {
    expect(selectionFromForm({ ...form, endDate: "2026-12-06" })).toBeNull();
    expect(selectionFromForm({ ...form, date: "nope" })).toBeNull();
  });

  it("maps an all-day form to an exclusive end", () => {
    expect(selectionFromForm({ ...form, allDay: true })).toEqual({
      kind: "all-day",
      startDate: "2026-12-07",
      endDateExclusive: "2026-12-10",
    });
  });
});
