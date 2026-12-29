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
  startsAt: "2026-12-09T16:00:00.000Z",
  endsAt: "2026-12-09T16:30:00.000Z",
};
const stale = { code: "OCCURRENCE_STALE", message: "This repeating event changed." };

async function dropAndChoose(updateOccurrence: () => Promise<never>, events = [before]) {
  const hook = renderHook(({ current }) => useEventReschedule(current, vi.fn(), updateOccurrence), {
    initialProps: { current: events },
  });
  await act(() => hook.result.current.reschedule(before, dropped));
  return hook;
}

it.each([
  [stale, "Couldn’t save the change. This repeating event changed."],
  [
    { code: "EXCEPTIONS_ORPHANED", message: "Confirm." },
    "Couldn’t save the change. It would discard changes made to single events. Open the event to confirm the change.",
  ],
  [
    { code: "NATIVE_ERROR", message: "internal" },
    "Couldn’t save the change. The event is unchanged.",
  ],
  [new TypeError("internal"), "Couldn’t save the change. The event is unchanged."],
])("says why a recurring reschedule failed and keeps the change", async (reason, message) => {
  const updateOccurrence = vi.fn().mockRejectedValue(reason);
  const hook = await dropAndChoose(updateOccurrence);

  await act(() => hook.result.current.chooseScope("occurrence"));

  expect(hook.result.current.notice).toMatchObject({
    failed: true,
    message,
    retry: { input: dropped },
  });
  expect(hook.result.current.pending).toBeNull();
});

it("saves with the revision the event has when the scope is chosen", async () => {
  const updateOccurrence = vi.fn().mockRejectedValue(stale);
  const hook = await dropAndChoose(updateOccurrence);
  hook.rerender({
    current: [{ ...before, occurrence: { ...before.occurrence!, revision: "2" } }],
  });

  await act(() => hook.result.current.chooseScope("occurrence"));

  expect(updateOccurrence).toHaveBeenCalledWith(
    expect.objectContaining({
      target: { seriesId: "series", originalStart: "20261209T090000", revision: "2" },
    }),
  );
});

it("offers the failed change again", async () => {
  const hook = await dropAndChoose(vi.fn().mockRejectedValue(stale));
  await act(() => hook.result.current.chooseScope("occurrence"));

  await act(() => hook.result.current.retry());

  expect(hook.result.current.scopePrompt).toEqual({ before, input: dropped });
});

it("skips the scope prompt when the preference says this event only", async () => {
  const updateOccurrence = vi.fn().mockResolvedValue({ revision: "2" });
  const hook = renderHook(() =>
    useEventReschedule([before], vi.fn(), updateOccurrence, "occurrence"),
  );

  await act(() => hook.result.current.reschedule(before, dropped));

  expect(hook.result.current.scopePrompt).toBeNull();
  expect(updateOccurrence).toHaveBeenCalledWith(
    expect.objectContaining({ scope: "occurrence", event: dropped }),
  );
});
