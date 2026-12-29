// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import { useEventReschedule } from "./useEventReschedule";

const events: CalendarEvent[] = [
  {
    id: "first",
    title: "First",
    startsAt: "2026-12-09T09:00:00.000Z",
    endsAt: "2026-12-09T10:00:00.000Z",
  },
  {
    id: "second",
    title: "Second",
    startsAt: "2026-12-09T11:00:00.000Z",
    endsAt: "2026-12-09T12:00:00.000Z",
  },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

it("keeps independent local saves visible without blocking each other", async () => {
  const first = deferred<CalendarEvent>();
  const second = deferred<CalendarEvent>();
  const updateEvent = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  const hook = renderHook(() => useEventReschedule(events, updateEvent));
  const firstInput: CreateEventInput = {
    title: "First",
    startsAt: "2026-12-09T10:00:00.000Z",
    endsAt: "2026-12-09T11:00:00.000Z",
  };
  const secondInput: CreateEventInput = {
    title: "Second",
    startsAt: "2026-12-09T12:00:00.000Z",
    endsAt: "2026-12-09T13:00:00.000Z",
  };
  let firstSave!: Promise<void>;
  let secondSave!: Promise<void>;

  act(() => {
    firstSave = hook.result.current.reschedule(events[0], firstInput);
    secondSave = hook.result.current.reschedule(events[1], secondInput);
  });

  expect(hook.result.current.pendingEvents).toEqual([
    { ...firstInput, id: "first" },
    { ...secondInput, id: "second" },
  ]);

  await act(async () => {
    first.resolve({ ...firstInput, id: "first" });
    await firstSave;
  });

  expect(hook.result.current.pendingEvents).toEqual([{ ...secondInput, id: "second" }]);

  await act(async () => {
    second.resolve({ ...secondInput, id: "second" });
    await secondSave;
  });

  expect(hook.result.current.pendingEvents).toEqual([]);
});
