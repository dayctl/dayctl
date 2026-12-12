import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createMemoryEventRepository } from "../repositories/memoryEventRepository";
import { useCalendarEvents } from "./useCalendarEvents";

afterEach(cleanup);

const validEvent = {
  title: "Project meeting",
  startsAt: "2026-12-17T09:00:00.000Z",
  endsAt: "2026-12-17T10:00:00.000Z",
};

const december = [{ startDate: "2026-12-01", endDate: "2027-01-01" }];

function setup(repository = createMemoryEventRepository()) {
  return renderHook(() => useCalendarEvents(repository, december, "UTC"));
}

describe("useCalendarEvents", () => {
  it("starts with an empty collection", async () => {
    const { result } = setup();

    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    expect(result.current.events).toEqual([]);
  });

  it("reloads committed remote changes through its live subscription", async () => {
    const repository = createMemoryEventRepository();
    let notify: (() => void) | undefined;
    repository.subscribe = (onChange) => {
      notify = onChange;
      return Promise.resolve(() => {});
    };
    const { result } = setup(repository);
    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));

    await act(async () => {
      await repository.create({ ...validEvent, title: "Changed in Google" });
      notify?.();
    });

    await waitFor(() => expect(result.current.events[0]?.title).toBe("Changed in Google"));
  });

  it("refreshes cached ranges with provider instances after a synchronization notice", async () => {
    const repository = createMemoryEventRepository();
    const instances: Awaited<ReturnType<typeof repository.listRange>>["events"] = [];
    repository.listRange = () => Promise.resolve({ events: [...instances], failures: [] });
    let notify: (() => void) | undefined;
    repository.subscribe = (onChange) => {
      notify = onChange;
      return Promise.resolve(() => {});
    };
    const { result } = setup(repository);
    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    expect(result.current.events).toEqual([]);

    instances.push({
      id: "remote-instance",
      calendarId: "google",
      title: "Standup",
      startsAt: "2026-12-17T09:00:00.000Z",
      endsAt: "2026-12-17T09:30:00.000Z",
    });
    act(() => notify?.());

    await waitFor(() =>
      expect(result.current.events.map((event) => event.id)).toEqual(["remote-instance"]),
    );
  });

  it("exposes live subscription failures instead of suppressing them", async () => {
    const repository = createMemoryEventRepository();
    repository.subscribe = () => Promise.reject(new Error("internal bridge details"));
    const { result } = setup(repository);

    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    expect(result.current.subscriptionError).toBe("Live calendar refresh is unavailable.");
  });

  it("creates an event with a unique identifier", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent(validEvent);
      await result.current.createEvent(validEvent);
    });

    expect(result.current.events).toHaveLength(2);

    expect(result.current.events[0].id).not.toBe(result.current.events[1].id);
  });

  it("normalizes the event title", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent({
        ...validEvent,
        title: "  Project meeting  ",
      });
    });

    expect(result.current.events[0].title).toBe("Project meeting");
  });

  it("updates an existing event without changing its id", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent(validEvent);
    });

    const id = result.current.events[0].id;

    await act(async () => {
      await result.current.updateEvent(id, {
        ...validEvent,
        title: "Updated meeting",
      });
    });

    expect(result.current.events[0]).toEqual({
      ...validEvent,
      calendarId: "local-personal",
      id,
      title: "Updated meeting",
    });
  });

  it("deletes an existing event", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent(validEvent);
    });

    const id = result.current.events[0].id;

    await act(async () => {
      await result.current.deleteEvent(id);
    });

    expect(result.current.events).toEqual([]);
  });

  it("rejects an empty event title", async () => {
    const { result } = setup();

    await expect(
      result.current.createEvent({
        ...validEvent,
        title: " ",
      }),
    ).rejects.toThrow("Event title is required.");

    expect(result.current.events).toEqual([]);
  });

  it("rejects invalid date ranges", async () => {
    const { result } = setup();

    await expect(
      result.current.createEvent({
        ...validEvent,
        endsAt: validEvent.startsAt,
      }),
    ).rejects.toThrow("End time must be after start time.");
  });

  it("rejects malformed timestamps before changing application state", async () => {
    const { result } = setup();

    await expect(
      result.current.createEvent({
        ...validEvent,
        startsAt: "2026-02-30T09:00:00Z",
      }),
    ).rejects.toThrow("Invalid event date or time.");
    expect(result.current.events).toEqual([]);
  });

  it("leaves the event unchanged when an update fails validation", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent(validEvent);
    });
    const original = result.current.events[0];

    await expect(
      result.current.updateEvent(original.id, {
        ...validEvent,
        title: "Invalid update",
        endsAt: validEvent.startsAt,
      }),
    ).rejects.toThrow("End time must be after start time.");
    expect(result.current.events).toEqual([original]);
  });

  it("reports loading, failure and a successful retry", async () => {
    const repository = createMemoryEventRepository();
    const saved = await repository.create(validEvent);
    const list = vi
      .spyOn(repository, "listRange")
      .mockRejectedValueOnce(new Error("Unable to access the event database."));
    const { result } = setup(repository);

    expect(result.current.loadState.status).toBe("loading");
    await waitFor(() =>
      expect(result.current.loadState).toEqual({
        status: "failed",
        message: "Unable to access the event database.",
      }),
    );

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    expect(result.current.events).toEqual([saved]);
    expect(list.mock.calls[1]).toEqual(list.mock.calls[0]);
  });

  it("applies rapid updates in the order they were requested", async () => {
    const repository = createMemoryEventRepository();
    const saved = await repository.create(validEvent);
    const update = repository.update;
    let release = () => {};
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const spy = vi.spyOn(repository, "update").mockImplementationOnce(async (id, input) => {
      await slow;
      return update(id, input);
    });
    const { result } = setup(repository);

    await act(async () => {
      const first = result.current.updateEvent(saved.id, { ...validEvent, title: "First" });
      const second = result.current.updateEvent(saved.id, { ...validEvent, title: "Second" });
      await Promise.resolve();
      release();
      await Promise.all([first, second]);
    });

    expect(spy).toHaveBeenCalledTimes(2);
    expect(result.current.events[0].title).toBe("Second");
  });

  it("keeps the stored event when a delete fails", async () => {
    const repository = createMemoryEventRepository();
    const saved = await repository.create(validEvent);
    vi.spyOn(repository, "delete").mockRejectedValue(new Error("Disk full"));
    const { result } = setup(repository);

    await act(async () => {
      await expect(result.current.deleteEvent(saved.id)).rejects.toThrow("Disk full");
    });

    expect(result.current.events).toEqual([saved]);
  });

  it("moves an event between loaded ranges and drops a deleted one from every range", async () => {
    const repository = createMemoryEventRepository();
    const windows = [{ startDate: "2026-12-01", endDate: "2027-02-01" }];
    const { result } = renderHook(() => useCalendarEvents(repository, windows, "UTC"));
    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    const created = await act(() => result.current.createEvent(validEvent));
    expect(result.current.events.map((event) => event.id)).toEqual([created.id]);

    await act(() =>
      result.current.updateEvent(created.id, {
        title: validEvent.title,
        startsAt: "2027-01-20T09:00:00.000Z",
        endsAt: "2027-01-20T10:00:00.000Z",
      }),
    );
    expect(result.current.events[0].startsAt).toBe("2027-01-20T09:00:00.000Z");

    await act(() => result.current.deleteEvent(created.id));
    expect(result.current.events).toEqual([]);
    expect(await repository.list()).toEqual([]);
  });

  it("refuses to change a recurring occurrence through a single-event command", async () => {
    const repository = createMemoryEventRepository();
    const update = vi.spyOn(repository, "update");
    const remove = vi.spyOn(repository, "delete");
    const { result } = setup(repository);
    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    const occurrence = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e/20261217T090000";

    await expect(result.current.updateEvent(occurrence, validEvent)).rejects.toThrow(
      "A repeating event must be changed with a scope.",
    );
    await expect(result.current.deleteEvent(occurrence)).rejects.toThrow(
      "A repeating event must be changed with a scope.",
    );
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("keeps events visible and reports a failed refresh without clearing the calendar", async () => {
    const repository = createMemoryEventRepository();
    let notify: (() => void) | undefined;
    repository.subscribe = (onChange) => {
      notify = onChange;
      return Promise.resolve(() => {});
    };
    await repository.create(validEvent);
    const { result } = setup(repository);
    await waitFor(() => expect(result.current.events).toHaveLength(1));

    vi.spyOn(repository, "listRange").mockRejectedValue(new Error("Unable to access."));
    act(() => notify?.());

    await waitFor(() =>
      expect(result.current.loadState).toEqual({ status: "failed", message: "Unable to access." }),
    );
    expect(result.current.events).toHaveLength(1);
  });

  it("does not request a range before the live subscription is established", async () => {
    const repository = createMemoryEventRepository();
    let subscribed!: (cleanup: () => void) => void;
    repository.subscribe = () => new Promise((resolve) => (subscribed = resolve));
    const listRange = vi.spyOn(repository, "listRange");
    const { result } = setup(repository);

    await Promise.resolve();
    expect(listRange).not.toHaveBeenCalled();
    expect(result.current.loadState.status).toBe("loading");

    await act(() => {
      subscribed(() => {});
      return Promise.resolve();
    });
    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    expect(listRange.mock.calls[0][0]).toMatchObject({ startDate: "2026-12-01" });
  });
});
