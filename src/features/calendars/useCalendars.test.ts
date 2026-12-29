// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createMemoryCalendarRepository } from "./memoryCalendarRepository";
import { useCalendars } from "./useCalendars";

afterEach(cleanup);

describe("useCalendars", () => {
  it("loads calendars from the repository instead of fabricating Personal", async () => {
    const repository = createMemoryCalendarRepository();
    const { result } = renderHook(() => useCalendars(repository));

    expect(result.current.calendars).toEqual([]);
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.calendars[0]).toMatchObject({ id: "local-personal", name: "Personal" });
  });

  it("exposes calendar initialization errors and clears them on a successful refresh", async () => {
    const repository = createMemoryCalendarRepository();
    let notify: (() => void) | undefined;
    repository.subscribe = (onChange) => {
      notify = onChange;
      return Promise.resolve(() => undefined);
    };
    const list = vi
      .spyOn(repository, "list")
      .mockRejectedValueOnce(new Error("Unable to access the event database."));
    const { result } = renderHook(() => useCalendars(repository));

    await waitFor(() => expect(result.current.error).toBe("Unable to access the event database."));
    expect(result.current.calendars).toEqual([]);
    list.mockResolvedValueOnce(await createMemoryCalendarRepository().list());
    act(() => notify?.());
    await waitFor(() => expect(result.current.error).toBeNull());
  });

  it("shows a new order at once and restores it when saving fails", async () => {
    const repository = createMemoryCalendarRepository();
    const other = await repository.createLocal("Other", "#112233");
    const { result } = renderHook(() => useCalendars(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const ids = () => result.current.calendars.map(({ id }) => id);
    const order = [other.id, "local-personal"];

    await act(() => result.current.groupActions!.place({ id: other.id, groupId: null, order }));
    expect(ids()).toEqual(order);

    vi.spyOn(repository.groups!, "place").mockRejectedValueOnce(
      new Error("The calendars changed."),
    );
    await act(() =>
      result.current.groupActions!.place({
        id: other.id,
        groupId: null,
        order: [...order].reverse(),
      }),
    );
    expect(ids()).toEqual(order);
    expect(result.current.error).toBe("The calendars changed.");
  });

  it("hides a whole group and brings back each calendar's own visibility", async () => {
    const repository = createMemoryCalendarRepository();
    const other = await repository.createLocal("Other", "#112233");
    const { result } = renderHook(() => useCalendars(repository));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.groupActions!.create("Work", "local-personal"));
    await act(() => result.current.groupActions!.assign(other.id, result.current.groups[0].id));
    await act(() => result.current.update({ id: other.id, visible: false }));
    const { id } = result.current.groups[0];

    await act(() => result.current.groupActions!.update({ id, visible: false }));
    expect(result.current.visibleCalendarIds.size).toBe(0);
    await act(() => result.current.groupActions!.update({ id, visible: true }));
    expect([...result.current.visibleCalendarIds]).toEqual(["local-personal"]);

    await act(() => result.current.groupActions!.remove(id));
    expect(result.current.calendars).toHaveLength(2);
    expect(result.current.groups).toEqual([]);
  });
});
