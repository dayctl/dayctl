import { expect, it } from "vitest";

import type { CalendarEvent } from "../events/event.types";
import type { AgendaSection } from "./agendaSections";
import {
  describeEventCountdown,
  describeEventTime,
  describeSection,
  getEventProgress,
} from "./agendaText";

const now = new Date(2026, 11, 7, 10, 30);
const options = { now, dateFormat: "DD.MM.YYYY", timeFormat: "24h" } as const;
const event = (start: Date, end: Date): CalendarEvent => ({
  id: "a",
  title: "a",
  startsAt: start.toISOString(),
  endsAt: end.toISOString(),
});
const section = (kind: AgendaSection["kind"], day = 7): AgendaSection => ({
  key: kind,
  kind,
  date: new Date(2026, 11, day),
  events: [],
});
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);

it("says until when an event lasts and how much is left", () => {
  const ongoing = event(at(7, 10), at(7, 12));

  expect(describeEventTime(ongoing, section("now"), options)).toBe("Until 12:00");
  expect(describeEventCountdown(ongoing, section("now"), now)).toBe("1 h 30 min left");
  expect(getEventProgress(ongoing, now)).toBe(0.25);
  expect(describeEventTime(event(at(7, 10), at(8, 0)), section("now"), options)).toBe(
    "Until 00:00",
  );
  expect(describeEventTime(event(at(7, 10), at(8, 9)), section("now"), options)).toBe(
    "Until tomorrow 09:00",
  );
  expect(describeEventTime(event(at(7, 10), at(20, 9)), section("now"), options)).toBe(
    "Until 20.12.2026 09:00",
  );
});

it("counts down to the next event and names another day", () => {
  const next = event(at(8, 9), at(8, 10));

  expect(describeEventTime(next, section("next"), options)).toBe("Tomorrow 09:00 – 10:00");
  expect(describeEventCountdown(next, section("next"), now)).toBe("in 22 h 30 min");
  expect(describeEventCountdown(next, section("day", 8), now)).toBeNull();
});

it("describes days and events that run past midnight", () => {
  expect(
    ["now", "next", "day"].map((kind) => describeSection(section(kind as "day"), options)),
  ).toEqual(["Now", "Up next", "Today"]);
  expect(describeSection(section("day", 8), options)).toBe("Tomorrow");
  expect(describeEventTime(event(at(9, 22), at(10, 1)), section("day", 9), options)).toBe(
    "22:00 – Thu 01:00",
  );
});

it("keeps progress inside its track", () => {
  expect(getEventProgress(event(at(7, 11), at(7, 12)), now)).toBe(0);
  expect(getEventProgress(event(at(7, 10), at(7, 10)), now)).toBe(1);
});
