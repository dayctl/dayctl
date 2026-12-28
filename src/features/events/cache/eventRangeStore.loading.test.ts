import { describe, expect, it } from "vitest";
import type { EventRangeResult } from "../event.types";
import { EventRangeTooLargeError } from "../repositories/eventRepository";

import { createEventRangeStore } from "./eventRangeStore";
import { ZONE, allDay, deferred, repositoryOf, settle, empty } from "./eventRangeStore.testSupport";

describe("event range store", () => {
  it("loads a missing month once and then one neighbour on each side", async () => {
    const repository = repositoryOf(() => empty);
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    expect(repository.listRange.mock.calls.map(([range]) => range.startDate)).toEqual([
      "2026-06-01",
      "2026-05-01",
      "2026-07-01",
    ]);
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    expect(repository.listRange).toHaveBeenCalledTimes(3);
  });

  it("prefetches around the rendered period when another required range is distant", async () => {
    const repository = repositoryOf(() => empty);
    const store = createEventRangeStore();
    const required = ["2026-01", "2026-06", "2026-07"];

    store.ensure(repository, required, ZONE, ["2026-06", "2026-07"]);
    await settle();
    store.ensure(repository, required, ZONE, ["2026-06", "2026-07"]);
    await settle();

    expect(repository.listRange.mock.calls.map(([range]) => range.startDate)).toEqual([
      "2026-01-01",
      "2026-06-01",
      "2026-05-01",
      "2026-08-01",
    ]);
    expect(repository.listRange.mock.calls[1][0].endDate).toBe("2026-08-01");
  });

  it("keeps the collected event references stable when unrelated cache work settles", async () => {
    const repository = repositoryOf(() => ({
      events: [allDay("june", "2026-06-02", "2026-06-03")],
      failures: [],
    }));
    const store = createEventRangeStore();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    const first = store.view(["2026-06"]);
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    const second = store.view(["2026-06"]);
    expect(second.events).toBe(first.events);
    expect(second.failures).toBe(first.failures);
  });

  it("preserves event references when required windows expand over cached data", async () => {
    const spanning = allDay("spanning", "2026-06-30", "2026-07-02");
    const repository = repositoryOf(() => ({ events: [{ ...spanning }], failures: [] }));
    const store = createEventRangeStore();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    const first = store.view(["2026-06"]);

    store.ensure(repository, ["2026-06", "2026-07"], ZONE);
    await settle();
    const expanded = store.view(["2026-06", "2026-07"]);

    expect(expanded.events).toBe(first.events);
    expect(expanded.events[0]).toBe(first.events[0]);
  });

  it("never fetches a cached month again when navigating back to it", async () => {
    const repository = repositoryOf(() => empty);
    const store = createEventRangeStore();

    for (const month of ["2026-06", "2026-07", "2026-06", "2026-07", "2026-06"]) {
      store.ensure(repository, [month], ZONE);
      await settle();
    }

    const fetched = repository.listRange.mock.calls.map(([range]) => range.startDate);
    expect(new Set(fetched).size).toBe(fetched.length);
    expect(store.view(["2026-06"]).refreshing).toBe(false);
  });

  it("requests consecutive missing months together and shares identical requests", () => {
    const pending = deferred<EventRangeResult>();
    const repository = repositoryOf(() => pending.promise);
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-05", "2026-06", "2026-07"], ZONE);
    store.ensure(repository, ["2026-05", "2026-06", "2026-07"], ZONE);

    expect(repository.listRange).toHaveBeenCalledTimes(1);
    expect(repository.listRange).toHaveBeenCalledWith({
      startDate: "2026-05-01",
      endDate: "2026-08-01",
      timeZone: ZONE,
    });
  });

  it("asks for smaller ranges when storage refuses a large one", async () => {
    const repository = repositoryOf((range) => {
      const months =
        (Date.parse(range.endDate) - Date.parse(range.startDate)) / (28 * 24 * 60 * 60 * 1000);
      if (months > 1.5) throw new EventRangeTooLargeError("Too many occurrences.");
      return { events: [allDay(range.startDate, range.startDate, range.endDate)], failures: [] };
    });
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-04", "2026-05", "2026-06", "2026-07"], ZONE);
    await settle();

    const view = store.view(["2026-04", "2026-05", "2026-06", "2026-07"]);
    expect(view.error).toBeNull();
    expect(view.refreshing).toBe(false);
    expect(view.events.length).toBeGreaterThan(0);
    expect(store.months()).toEqual(expect.arrayContaining(["2026-04", "2026-07"]));
  });

  it("reports a single month that is still too large", async () => {
    const repository = repositoryOf(() => {
      throw new EventRangeTooLargeError("Too many occurrences.");
    });
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-04"], ZONE);
    await settle();

    expect(store.view(["2026-04"]).error).toBe("Too many occurrences.");
  });

  it("splits a result by month and keeps events that cross a boundary in both", async () => {
    const crossing = allDay("crossing", "2026-05-30", "2026-06-02");
    const repository = repositoryOf(() => ({
      events: [crossing, allDay("june", "2026-06-10", "2026-06-11")],
      failures: [],
    }));
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-05", "2026-06"], ZONE);
    await settle();

    expect(store.view(["2026-05"]).events).toEqual([crossing]);
    expect(
      store
        .view(["2026-06"])
        .events.map((event) => event.id)
        .sort(),
    ).toEqual(["crossing", "june"]);
    expect(store.view(["2026-05", "2026-06"]).events).toHaveLength(2);
  });

  it("bounds the number of cached months", async () => {
    const repository = repositoryOf(() => empty);
    const store = createEventRangeStore(4);

    for (let month = 1; month <= 12; month += 1) {
      store.ensure(repository, [`2026-${String(month).padStart(2, "0")}`], ZONE);
      await settle();
    }

    expect(store.months().length).toBeLessThanOrEqual(4);
  });
});
