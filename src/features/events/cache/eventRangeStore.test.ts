import { describe, expect, it, vi } from "vitest";

import type { CalendarEvent, EventRange, EventRangeResult } from "../event.types";
import { EventRangeTooLargeError } from "../repositories/eventRepository";
import type { EventRepository } from "../repositories/eventRepository";
import { createEventRangeStore } from "./eventRangeStore";

const ZONE = "UTC";

function allDay(id: string, startsAt: string, endsAt: string): CalendarEvent {
  return { id, title: id, allDay: true, startsAt, endsAt };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function repositoryOf(
  handler: (range: EventRange) => EventRangeResult | Promise<EventRangeResult>,
) {
  const listRange = vi.fn(
    (range: EventRange) => new Promise<EventRangeResult>((resolve) => resolve(handler(range))),
  );
  return { listRange } as unknown as EventRepository & { listRange: typeof listRange };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));
const empty = { events: [], failures: [] };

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

  it("keeps earlier events visible while another range loads and never mixes them in as complete", async () => {
    const june = deferred<EventRangeResult>();
    const repository = repositoryOf((range) =>
      range.startDate === "2026-06-01"
        ? { events: [allDay("a", "2026-06-02", "2026-06-03")], failures: [] }
        : june.promise,
    );
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    expect(store.view(["2026-06"]).events).toHaveLength(1);

    store.ensure(repository, ["2026-09"], ZONE);
    const view = store.view(["2026-09"]);

    expect(view.events.map((event) => event.id)).toEqual(["a"]);
    expect(view).toMatchObject({ loading: false, refreshing: true });
  });

  it("ignores responses that arrive out of order for abandoned navigation", async () => {
    const first = deferred<EventRangeResult>();
    const second = deferred<EventRangeResult>();
    const repository = repositoryOf((range) =>
      range.startDate === "2026-03-01" ? first.promise : second.promise,
    );
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-03"], ZONE);
    store.ensure(repository, ["2026-04"], ZONE);
    second.resolve({ events: [allDay("april", "2026-04-02", "2026-04-03")], failures: [] });
    await settle();
    first.resolve({ events: [allDay("march", "2026-03-02", "2026-03-03")], failures: [] });
    await settle();

    expect(store.view(["2026-04"]).events.map((event) => event.id)).toEqual(["april"]);
    expect(store.view(["2026-03"]).events.map((event) => event.id)).toEqual(["march"]);
  });

  it("does not let a response started before a deletion restore the event", async () => {
    const event = allDay("gone", "2026-06-02", "2026-06-03");
    const slow = deferred<EventRangeResult>();
    const repository = repositoryOf(vi.fn().mockResolvedValueOnce(empty));
    const store = createEventRangeStore();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    store.upsert(event);

    repository.listRange.mockReturnValueOnce(slow.promise);
    store.invalidate();
    store.ensure(repository, ["2026-06"], ZONE);
    store.remove("gone");
    slow.resolve({ events: [event], failures: [] });
    await settle();
    repository.listRange.mockResolvedValue(empty);
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    expect(store.view(["2026-06"]).events).toEqual([]);
  });

  it("shows a moved event in its new range only", async () => {
    const repository = repositoryOf(() => empty);
    const store = createEventRangeStore();
    store.ensure(repository, ["2026-06", "2026-07"], ZONE);
    await settle();

    store.upsert(allDay("moved", "2026-06-10", "2026-06-11"));
    expect(store.view(["2026-06"]).events).toHaveLength(1);
    store.upsert(allDay("moved", "2026-07-10", "2026-07-11"));

    expect(store.view(["2026-06"]).events).toEqual([]);
    expect(store.view(["2026-07"]).events).toHaveLength(1);
  });

  it("refetches stale months after an invalidation and keeps showing their events", async () => {
    let calls = 0;
    const repository = repositoryOf(() => ({
      events: [allDay(`call-${(calls += 1)}`, "2026-06-02", "2026-06-03")],
      failures: [],
    }));
    const store = createEventRangeStore();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    store.invalidate();
    expect(store.view(["2026-06"])).toMatchObject({ refreshing: true });
    expect(store.view(["2026-06"]).events.map((event) => event.id)).toEqual(["call-1"]);

    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    expect(store.view(["2026-06"]).events.map((event) => event.id)).toEqual(["call-2"]);
  });

  it("keeps cached events when a refresh fails and retries only on request", async () => {
    const repository = repositoryOf(vi.fn().mockResolvedValue(empty));
    const store = createEventRangeStore();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    store.upsert(allDay("kept", "2026-06-02", "2026-06-03"));

    repository.listRange.mockRejectedValue(new Error("Unable to access the event database."));
    store.invalidate();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    const calls = repository.listRange.mock.calls.length;
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    expect(repository.listRange.mock.calls.length).toBe(calls);
    expect(store.view(["2026-06"])).toMatchObject({
      error: "Unable to access the event database.",
      refreshing: false,
    });
    expect(store.view(["2026-06"]).events.map((event) => event.id)).toEqual(["kept"]);

    repository.listRange.mockResolvedValue(empty);
    store.retry();
    store.ensure(repository, ["2026-06"], ZONE);
    await settle();
    expect(store.view(["2026-06"]).error).toBeNull();
  });

  it("reports failed series apart from an empty result", async () => {
    const failure = {
      seriesId: "s",
      calendarId: "c",
      kind: "unsupported" as const,
      message: "No.",
    };
    const repository = repositoryOf(() => ({ events: [], failures: [failure] }));
    const store = createEventRangeStore();

    store.ensure(repository, ["2026-06"], ZONE);
    await settle();

    expect(store.view(["2026-06"])).toMatchObject({ events: [], failures: [failure], error: null });
  });

  it("drops cached months when the viewer time zone changes", async () => {
    const repository = repositoryOf(() => empty);
    const store = createEventRangeStore();
    store.ensure(repository, ["2026-06"], "UTC");
    await settle();
    const calls = repository.listRange.mock.calls.length;

    store.ensure(repository, ["2026-06"], "Europe/Prague");
    await settle();

    expect(repository.listRange.mock.calls.slice(calls)[0][0]).toMatchObject({
      startDate: "2026-06-01",
      timeZone: "Europe/Prague",
    });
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
