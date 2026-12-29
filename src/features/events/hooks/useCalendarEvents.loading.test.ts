// @vitest-environment jsdom
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryEventRepository } from "../repositories/memoryEventRepository";

import { validEvent, setup } from "./useCalendarEvents.testSupport";

afterEach(cleanup);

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
