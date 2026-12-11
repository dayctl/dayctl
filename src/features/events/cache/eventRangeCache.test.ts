import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "../event.types";
import {
  createEventRangeCache,
  groupRuns,
  monthWindow,
  monthsCovering,
  nextMonth,
  previousMonth,
} from "./eventRangeCache";

const allDay = (id: string, startsAt: string, endsAt: string): CalendarEvent => ({
  id,
  title: id,
  allDay: true,
  startsAt,
  endsAt,
});

const chunk = (events: CalendarEvent[] = []) => ({ events, failures: [], stale: false });

describe("month arithmetic", () => {
  it("covers a half-open window without its end month when it ends at a month start", () => {
    expect(monthsCovering({ startDate: "2026-12-28", endDate: "2027-01-01" })).toEqual(["2026-12"]);
    expect(monthsCovering({ startDate: "2026-12-28", endDate: "2027-01-02" })).toEqual([
      "2026-12",
      "2027-01",
    ]);
    expect(monthsCovering({ startDate: "2026-02-01", endDate: "2026-03-01" })).toEqual(["2026-02"]);
  });

  it("moves across year boundaries", () => {
    expect(nextMonth("2026-12")).toBe("2027-01");
    expect(previousMonth("2027-01")).toBe("2026-12");
    expect(monthWindow("2026-12")).toEqual({ startDate: "2026-12-01", endDate: "2027-01-01" });
  });

  it("joins consecutive months into bounded runs", () => {
    expect(groupRuns(["2026-01", "2026-02", "2026-04"])).toEqual([
      ["2026-01", "2026-02"],
      ["2026-04"],
    ]);
    const year = Array.from({ length: 14 }, (_, index) =>
      index < 12 ? `2026-${String(index + 1).padStart(2, "0")}` : `2027-0${index - 11}`,
    );
    expect(groupRuns(year).map((run) => run.length)).toEqual([12, 2]);
  });
});

describe("range cache", () => {
  it("evicts the least recently used month beyond its capacity", () => {
    const cache = createEventRangeCache(2);

    cache.put("2026-01", chunk());
    cache.put("2026-02", chunk());
    cache.get("2026-01");
    cache.put("2026-03", chunk());

    expect(cache.keys()).toEqual(["2026-01", "2026-03"]);
  });

  it("moves a saved event between months and removes a deleted one", () => {
    const cache = createEventRangeCache(4);
    const event = allDay("a", "2026-01-10", "2026-01-11");
    cache.put("2026-01", chunk([event]));
    cache.put("2026-02", chunk());

    cache.upsert({ ...event, startsAt: "2026-02-10", endsAt: "2026-02-11" });

    expect(cache.collect(["2026-01"]).events).toEqual([]);
    expect(cache.collect(["2026-02"]).events).toHaveLength(1);

    cache.remove("a");
    expect(cache.collect(["2026-01", "2026-02"]).events).toEqual([]);
  });

  it("keeps an event in every month it overlaps and reports it once", () => {
    const cache = createEventRangeCache(4);
    const event = allDay("span", "2026-01-30", "2026-02-02");
    cache.put("2026-01", chunk());
    cache.put("2026-02", chunk());

    cache.upsert(event);

    expect(cache.peek("2026-01")?.events).toEqual([event]);
    expect(cache.peek("2026-02")?.events).toEqual([event]);
    expect(cache.collect(["2026-01", "2026-02"]).events).toEqual([event]);
  });

  it("marks every month stale without dropping its events", () => {
    const cache = createEventRangeCache(2);
    cache.put("2026-01", chunk([allDay("a", "2026-01-01", "2026-01-02")]));

    cache.markStale();

    expect(cache.peek("2026-01")?.stale).toBe(true);
    expect(cache.collect(["2026-01"]).events).toHaveLength(1);
  });
});
