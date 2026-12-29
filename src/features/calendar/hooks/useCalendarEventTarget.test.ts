// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { CalendarEventTarget } from "../../../platform/tauri/reminders";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { useCalendarEventTarget } from "./useCalendarEventTarget";

const native = vi.hoisted(() => ({
  notify: (): void => undefined,
  take: vi.fn<() => Promise<CalendarEventTarget | null>>(),
}));

vi.mock("../../../platform/tauri/reminders", () => ({
  tauriReminders: {
    supported: () => true,
    takePendingOpen: native.take,
    subscribeToOpen: (handler: () => void) => {
      native.notify = handler;
      return () => undefined;
    },
  },
}));

const target: CalendarEventTarget = {
  eventId: "series/20261209T090000",
  startsAt: new Date(2026, 11, 9, 9).toISOString(),
  allDay: false,
};
const day = new Date(2026, 11, 9);
const anchor = { source: "calendar", date: "2026-12-09" };

function setup(editing = false) {
  const show = vi.fn();
  const onSelectDate = vi.fn();
  const hook = renderHook(
    (props: { editing: boolean }) =>
      useCalendarEventTarget({
        overlay: { editing: props.editing, show } as unknown as EventOverlayController,
        blocked: false,
        onSelectDate,
      }),
    { initialProps: { editing } },
  );

  return { ...hook, show, onSelectDate };
}

beforeEach(() => native.take.mockReset().mockResolvedValue(null));
afterEach(cleanup);

it("opens the occurrence chosen before the window was ready", async () => {
  native.take.mockResolvedValue(target);
  const { show, onSelectDate } = setup();

  await waitFor(() => expect(show).toHaveBeenCalledWith(target.eventId, anchor));
  expect(onSelectDate).toHaveBeenCalledWith(day);
});

it("opens a later choice and keeps an open editor until it closes", async () => {
  const { show, rerender } = setup(true);
  native.take.mockResolvedValue(target);

  await act(async () => {
    native.notify();
    await Promise.resolve();
  });
  expect(show).not.toHaveBeenCalled();

  rerender({ editing: false });
  expect(show).toHaveBeenCalledExactlyOnceWith(target.eventId, anchor);
  rerender({ editing: true });
  rerender({ editing: false });
  expect(show).toHaveBeenCalledOnce();
});
