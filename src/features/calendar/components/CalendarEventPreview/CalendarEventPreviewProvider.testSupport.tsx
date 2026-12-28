import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, vi } from "vitest";
import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import type { CalendarEvent } from "../../../events/event.types";
import { useEventPreview } from "../../context/eventPreviewContext";
import { CalendarEventPreviewProvider } from "./CalendarEventPreviewProvider";

export const event: CalendarEvent = {
  id: "a",
  title: "Review",
  startsAt: "2026-12-08T09:00:00.000Z",
  endsAt: "2026-12-08T10:00:00.000Z",
};

function Chip() {
  const preview = useEventPreview()!;

  return (
    <button
      type="button"
      onPointerEnter={(pointer) => preview.request({ event, anchor: pointer.currentTarget })}
      onPointerLeave={preview.leave}
    >
      chip
    </button>
  );
}

export function view(events: CalendarEvent[], resetKey = "week", disabled = false) {
  return (
    <PreferencesProvider>
      <CalendarEventPreviewProvider events={events} disabled={disabled} resetKey={resetKey}>
        <div data-pager-current>
          <Chip />
        </div>
      </CalendarEventPreviewProvider>
    </PreferencesProvider>
  );
}

export const wait = (milliseconds: number) => {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
};

export const preview = () => document.querySelector("[data-event-hover-preview]");
export const hover = () => fireEvent.pointerEnter(screen.getByRole("button", { name: "chip" }));

export function open() {
  const rendered = render(view([event]));
  hover();
  wait(450);
  expect(preview()?.textContent).toContain("Review");
  return rendered;
}
