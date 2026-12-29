// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import { useEventReschedule } from "./useEventReschedule";

const before: CalendarEvent = {
  id: "series/20261209T090000",
  title: "Standup",
  startsAt: "2026-12-09T09:00:00.000Z",
  endsAt: "2026-12-09T09:30:00.000Z",
  occurrence: {
    seriesId: "series",
    originalStart: "20261209T090000",
    revision: "1",
    modified: false,
  },
};
const dropped: CreateEventInput = {
  title: "Standup",
  startsAt: "2026-12-10T09:00:00.000Z",
  endsAt: "2026-12-10T09:30:00.000Z",
};
const result = {
  seriesId: "series",
  deleted: false,
  removedExceptions: 0,
  revision: "2",
  originalStart: "20261209T090000",
};

function setup(updateOccurrence = vi.fn().mockResolvedValue(result)) {
  const updateEvent = vi.fn();
  const hook = renderHook(() => useEventReschedule([before], updateEvent, updateOccurrence));

  return { hook, updateEvent, updateOccurrence };
}

it("asks for a scope instead of writing when an occurrence is dropped", async () => {
  const { hook, updateEvent, updateOccurrence } = setup();

  await act(() => hook.result.current.reschedule(before, dropped));

  expect(hook.result.current.scopePrompt).toEqual({ before, input: dropped });
  expect(hook.result.current.pending).toMatchObject({ id: before.id, ...dropped });
  expect(updateEvent).not.toHaveBeenCalled();
  expect(updateOccurrence).not.toHaveBeenCalled();
});

it("leaves everything untouched when the scope selection is cancelled", async () => {
  const { hook, updateOccurrence } = setup();
  await act(() => hook.result.current.reschedule(before, dropped));

  act(() => hook.result.current.cancelScope());

  expect(hook.result.current.scopePrompt).toBeNull();
  expect(hook.result.current.notice).toBeNull();
  expect(updateOccurrence).not.toHaveBeenCalled();
});

it("writes with the chosen scope and the original recurrence position", async () => {
  const { hook, updateOccurrence } = setup();
  await act(() => hook.result.current.reschedule(before, dropped));

  await act(() => hook.result.current.chooseScope("following"));

  expect(updateOccurrence).toHaveBeenCalledTimes(1);
  expect(updateOccurrence.mock.calls[0][0]).toMatchObject({
    scope: "following",
    target: { seriesId: "series", originalStart: "20261209T090000", revision: "1" },
    event: dropped,
  });
  expect(hook.result.current.notice).toMatchObject({ failed: false });
  expect(hook.result.current.scopePrompt).toBeNull();
});

it("restores the view and reports a failed write", async () => {
  const { hook } = setup(vi.fn().mockRejectedValue(new Error("Stale.")));
  await act(() => hook.result.current.reschedule(before, dropped));

  await act(() => hook.result.current.chooseScope("occurrence"));

  expect(hook.result.current.notice).toMatchObject({ failed: true });
  expect(hook.result.current.pending).toBeNull();
});

it("does nothing for an occurrence when the repository cannot change series", async () => {
  const hook = renderHook(() => useEventReschedule([before], vi.fn()));

  await act(() => hook.result.current.reschedule(before, dropped));

  expect(hook.result.current.scopePrompt).toBeNull();
});

it("changes only the dropped occurrence when that is the preference", async () => {
  const updateOccurrence = vi.fn().mockResolvedValue(result);
  const hook = renderHook(() =>
    useEventReschedule([before], vi.fn(), updateOccurrence, "occurrence"),
  );

  await act(() => hook.result.current.reschedule(before, dropped));

  expect(hook.result.current.scopePrompt).toBeNull();
  expect(updateOccurrence.mock.calls[0][0]).toMatchObject({ scope: "occurrence" });
});

it("drops the question when the event disappears", async () => {
  const hook = renderHook(({ events }) => useEventReschedule(events, vi.fn(), vi.fn()), {
    initialProps: { events: [before] },
  });
  await act(() => hook.result.current.reschedule(before, dropped));

  hook.rerender({ events: [] });

  expect(hook.result.current.scopePrompt).toBeNull();
  expect(hook.result.current.pending).toBeNull();
});
