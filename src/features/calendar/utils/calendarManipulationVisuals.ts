import { tauriHaptics } from "../../../platform/tauri/haptics";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import type { DateFormat } from "../../../shared/dateFormat";
import { formatClockTime, formatFullCalendarDate } from "../../../shared/formatters";
import type { TimeFormat } from "../../../shared/formatters";
import { playMotion } from "../../../shared/motion";
import type { CreateEventInput } from "../../events/event.types";
import type { EventAnchorPoint } from "../../events/eventOverlay.types";
import { createCalendarDragOverlay, findDroppedEvent } from "./calendarDragOverlay";
import type { CalendarDragSession } from "./calendarGesture.types";
import type { CalendarManipulationSource } from "./calendarManipulation";
import type { resolveManipulationAt } from "./calendarManipulationSource";
import { getGridPosition, readGridRange } from "./timeGridGeometry";

interface ManipulationView extends Pick<ReturnType<typeof resolveManipulationAt>, "cell" | "drop"> {
  preview: CreateEventInput | null;
  invalid: boolean;
}

interface ManipulationFormat {
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  haptics: boolean;
}

function applyFollow(root: HTMLElement | null, position: string) {
  root
    ?.querySelectorAll<HTMLElement>(".time-grid__drag-preview")
    .forEach((preview) => preview.style.setProperty("--follow", position));
}

function settleResize(element: HTMLElement, from: DOMRect) {
  const to = element.getBoundingClientRect();

  playMotion(
    element,
    [
      { translate: `0 ${from.top - to.top}px`, height: `${from.height}px` },
      { translate: "0 0", height: `${to.height}px` },
    ],
    "settle",
    "spring",
  );
}

export function createManipulationVisuals() {
  let overlay: ReturnType<typeof createCalendarDragOverlay> = null;
  let target: HTMLElement | null = null;
  let followed = "";
  let boundary = "";

  function mark(cell: HTMLElement | null) {
    if (target !== cell) {
      target?.removeAttribute("data-drop-target");
      target = cell;
    }

    cell?.setAttribute("data-drop-target", "true");
  }

  function announceBoundary(value: Date, haptics: boolean) {
    const next = `${value.toDateString()} ${value.getHours()}`;
    const crossed = boundary !== "" && boundary !== next;

    boundary = next;
    if (crossed && haptics) tauriHaptics.perform("alignment");
  }

  function describe(preview: CreateEventInput, overDate: boolean, format: ManipulationFormat) {
    const { timeFormat, dateFormat } = format;
    const date = preview.allDay
      ? calendarDateToLocalDate(preview.startsAt)
      : new Date(preview.startsAt);
    const day = formatFullCalendarDate(date, dateFormat);
    const start = formatClockTime(date, timeFormat);

    overlay?.setDestination(preview.allDay ? day : `${day}, ${start}`, overDate);
    if (!preview.allDay) {
      overlay?.setTime(`${start} – ${formatClockTime(new Date(preview.endsAt), timeFormat)}`);
    }
  }

  return {
    begin(root: HTMLElement, session: CalendarDragSession) {
      if (session.kind === "move") overlay = createCalendarDragOverlay(root, session);

      root.setAttribute("data-manipulating", session.kind);
      boundary = "";
    },
    move: (point: EventAnchorPoint) => overlay?.move(point),
    refresh(root: HTMLElement | null) {
      applyFollow(root, followed);
      overlay?.markSources();
    },
    update(
      root: HTMLElement,
      kind: CalendarManipulationSource["kind"],
      { cell, drop, preview, invalid }: ManipulationView,
      format: ManipulationFormat,
    ) {
      if (kind.startsWith("resize") && drop && cell) {
        followed = getGridPosition(drop.minute, readGridRange(cell));
        applyFollow(root, followed);
      }

      if (preview) {
        const edge = kind === "resize-end" ? preview.endsAt : preview.startsAt;

        announceBoundary(new Date(edge), format.haptics);
        describe(preview, cell?.dataset.dropDate !== undefined, format);
      }

      if (invalid) overlay?.setDestination("Can’t drop here");

      mark(invalid || kind === "create" ? null : cell);
      root.toggleAttribute("data-drop-invalid", invalid);
    },
    release(
      root: HTMLElement | null,
      source: CalendarManipulationSource | null,
      point: EventAnchorPoint,
    ) {
      const eventId = source && source.kind !== "create" ? source.event.id : null;
      const find = () => (root && eventId ? findDroppedEvent(root, eventId, point) : null);
      const resized = source?.kind.startsWith("resize") ? find()?.getBoundingClientRect() : null;
      const miniDate = target?.dataset.dropDate ? target : null;
      const dragged = overlay;

      overlay = null;
      mark(null);
      root?.removeAttribute("data-manipulating");
      root?.removeAttribute("data-drop-invalid");

      return {
        cancel: () => dragged?.finish("cancel"),
        drop() {
          const dropped = find();

          dragged?.finish("drop", dropped, miniDate?.getBoundingClientRect());
          if (dropped && resized) settleResize(dropped, resized);
        },
      };
    },
    dispose() {
      overlay?.dispose();
      overlay = null;
    },
  };
}
