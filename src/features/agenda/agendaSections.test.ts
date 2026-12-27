import { expect, it } from "vitest";

import type { CalendarEvent } from "../events/event.types";
import { getAgendaSections } from "./agendaSections";

const now = new Date(2026, 11, 7, 10, 30);
const timed = (id: string, day: number, from: number, to: number): CalendarEvent => ({
  id,
  title: id,
  startsAt: new Date(2026, 11, day, from).toISOString(),
  endsAt: new Date(2026, 11, day, to).toISOString(),
});
const allDay = (id: string, startsAt: string, endsAt: string): CalendarEvent => ({
  id,
  title: id,
  allDay: true,
  startsAt,
  endsAt,
});

const ids = (events: CalendarEvent[]) =>
  getAgendaSections(events, now).map(({ key, events: listed }) => [
    key,
    listed.map(({ id }) => id),
  ]);

it("groups what is on now and what comes next, each event once", () => {
  expect(
    ids([
      timed("past", 7, 8, 9),
      timed("later", 7, 15, 16),
      timed("parallel", 7, 15, 17),
      timed("evening", 7, 18, 19),
      timed("ongoing", 7, 10, 11),
      timed("tomorrow", 8, 9, 10),
      allDay("trip", "2026-12-06", "2026-12-10"),
      allDay("ended", "2026-12-06", "2026-12-07"),
      allDay("holiday", "2026-12-09", "2026-12-10"),
      timed("far", 20, 9, 10),
    ]),
  ).toEqual([
    ["now", ["ongoing"]],
    ["next", ["later", "parallel"]],
    ["2026-12-07", ["trip", "evening"]],
    ["2026-12-08", ["tomorrow"]],
    ["2026-12-09", ["holiday"]],
  ]);
});

it("stays short on a busy week", () => {
  const events = Array.from({ length: 40 }, (_, index) =>
    timed(`e${index}`, 7 + (index % 5), 15, 16),
  );

  expect(getAgendaSections(events, now).flatMap((section) => section.events)).toHaveLength(20);
});

it("leaves an event more than a day away in its day", () => {
  expect(ids([timed("far", 9, 9, 10)])).toEqual([["2026-12-09", ["far"]]]);
});
