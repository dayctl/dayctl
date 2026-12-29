// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryEventRepository } from "../repositories/memoryEventRepository";
import { useCalendarEvents } from "./useCalendarEvents";
import { validEvent, setup } from "./useCalendarEvents.testSupport";

afterEach(cleanup);

describe("useCalendarEvents", () => {
  it("creates an event with a unique identifier", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent(validEvent);
      await result.current.createEvent(validEvent);
    });

    expect(result.current.events).toHaveLength(2);

    expect(result.current.events[0].id).not.toBe(result.current.events[1].id);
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
});
