import { describe, expect, it } from "vitest";

import {
  DATE_FORMATS,
  DEFAULT_DATE_FORMAT,
  formatCalendarDate,
  formatLocalDate,
  padDateFields,
  parseFormattedDate,
} from "./dateFormat";

const SAMPLES: Record<(typeof DATE_FORMATS)[number], string> = {
  "DD.MM.YYYY": "07.03.2026",
  "MM.DD.YYYY": "03.07.2026",
  "YYYY.MM.DD": "2026.03.07",
  "DD/MM/YYYY": "07/03/2026",
  "MM/DD/YYYY": "03/07/2026",
  "YYYY/MM/DD": "2026/03/07",
  "DD-MM-YYYY": "07-03-2026",
  "MM-DD-YYYY": "03-07-2026",
  "YYYY-MM-DD": "2026-03-07",
};

it("keeps the day-first dotted format as the default", () => {
  expect(DEFAULT_DATE_FORMAT).toBe("DD.MM.YYYY");
});

describe.each(DATE_FORMATS)("%s", (format) => {
  const render = (iso: string) => formatCalendarDate(iso, format);

  it("formats and parses a date", () => {
    expect(render("2026-03-07")).toBe(SAMPLES[format]);
    expect(parseFormattedDate(SAMPLES[format], format)).toBe("2026-03-07");
  });

  it.each([
    "2024-02-29",
    "2000-02-29",
    "2026-12-31",
    "2026-01-01",
    "2026-03-08",
    "2026-03-29",
    "2026-10-25",
    "2026-11-01",
  ])("round trips %s, including daylight saving transition days", (iso) => {
    expect(parseFormattedDate(render(iso), format)).toBe(iso);
    const [year, month, day] = iso.split("-").map(Number);
    expect(formatLocalDate(new Date(year, month - 1, day), format)).toBe(render(iso));
  });

  it("rejects impossible dates without rolling them over", () => {
    const build = (year: string, month: string, day: string) =>
      format.replace("YYYY", year).replace("MM", month).replace("DD", day);

    for (const value of [
      build("2025", "02", "29"),
      build("1900", "02", "29"),
      build("2026", "04", "31"),
      build("2026", "13", "01"),
      build("2026", "00", "10"),
      build("2026", "01", "00"),
    ]) {
      expect(parseFormattedDate(value, format)).toBeNull();
    }
  });

  it("rejects malformed input and other separators", () => {
    const valid = SAMPLES[format];
    const separator = format.replace(/[YMD]/g, "")[0];

    for (const other of [".", "/", "-", " "].filter((item) => item !== separator)) {
      expect(parseFormattedDate(valid.split(separator).join(other), format)).toBeNull();
    }
    for (const value of [
      "",
      valid.slice(0, -1),
      `${valid}0`,
      ` ${valid}`,
      `${valid}${separator}`,
      valid.replace("2026", "26"),
      valid.replace("07", "7"),
      valid.replace("07", "aa"),
    ]) {
      expect(parseFormattedDate(value, format)).toBeNull();
    }
  });

  it("pads single digit days and months only", () => {
    const short = SAMPLES[format].replace("07", "7").replace("03", "3");

    expect(padDateFields(short, format)).toBe(SAMPLES[format]);
  });
});

it("rejects invalid date-only values", () => {
  expect(() => formatCalendarDate("2026-02-29", "DD.MM.YYYY")).toThrow("Invalid calendar date.");
});
