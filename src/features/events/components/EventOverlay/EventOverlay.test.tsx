import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import type { CalendarEvent } from "../../event.types";
import type { EventOverlayController } from "../../hooks/useEventOverlay";
import { EventOverlay } from "./EventOverlay";

afterEach(cleanup);

const event: CalendarEvent = {
  id: "a",
  title: "Review",
  startsAt: "2026-12-08T09:00:00.000Z",
  endsAt: "2026-12-08T10:00:00.000Z",
};

it("closes details once their event disappears, but not while it is still loading", () => {
  const dismiss = vi.fn();
  const overlay = {
    state: { mode: "details", eventId: "a", anchor: { source: "calendar", date: "2026-12-08" } },
    restoreRef: { current: null },
    busyRef: { current: false },
    dismiss,
  } as unknown as EventOverlayController;
  const view = (events: CalendarEvent[]) => (
    <PreferencesProvider>
      <EventOverlay
        overlay={overlay}
        events={events}
        calendars={[]}
        compact={false}
        onRequestDelete={vi.fn()}
        onDelete={vi.fn()}
      />
    </PreferencesProvider>
  );

  const { rerender } = render(view([]));
  expect(dismiss).not.toHaveBeenCalled();

  rerender(view([event]));
  rerender(view([]));
  expect(dismiss).toHaveBeenCalledOnce();
});
