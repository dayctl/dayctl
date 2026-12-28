import { describe, expect, it, vi } from "vitest";
import type { EventRangeResult } from "../event.types";

import { createEventRangeStore } from "./eventRangeStore";
import { ZONE, allDay, deferred, repositoryOf, settle, empty } from "./eventRangeStore.testSupport";

describe("event range store", () => {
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
});
