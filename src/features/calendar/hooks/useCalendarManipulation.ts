import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { flushSync } from "react-dom";

import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import type { EventAnchorPoint } from "../../events/eventOverlay.types";
import { isSameEventContent } from "../../events/utils/eventMove";
import type { CalendarDragHandler, CalendarDragSession } from "../utils/calendarGesture.types";
import { canGrab, getGrabOffset, resolveManipulation } from "../utils/calendarManipulation";
import type { CalendarManipulationSource } from "../utils/calendarManipulation";
import { isSameManipulationState } from "../utils/calendarManipulationState";
import type { CalendarManipulationState } from "../utils/calendarManipulationState";
import type { CalendarSelection } from "../utils/calendarSelection";
import {
  getAutoScrollStep,
  getColumnMinute,
  getDropCell,
  getDropTarget,
} from "../utils/timeGridDrag";
import { applicationOperationLock } from "../../../shared/applicationOperationLock";
import { createCalendarDragOverlay, findDroppedEvent } from "../utils/calendarDragOverlay";
import { getAutoScrollDistance } from "../utils/timeGridDrag";
import { getGridPosition, readGridRange } from "../utils/timeGridGeometry";
import { formatClockTime, formatFullCalendarDate } from "../../../shared/formatters";
import type { DateFormat } from "../../../shared/dateFormat";
import type { TimeFormat } from "../../../shared/formatters";
import { playMotion } from "../../../shared/motion";
import { tauriHaptics } from "../../../platform/tauri/haptics";

export type { CalendarManipulationState } from "../utils/calendarManipulationState";

interface UseCalendarManipulationOptions {
  rootRef: RefObject<HTMLElement | null>;
  events: readonly CalendarEvent[];
  enabled: boolean;
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  haptics: boolean;
  snapMinutes: number;
  isSaving: (eventId: string) => boolean;
  onSourceChange: (event: CalendarEvent | null) => void;
  onCommit: (before: CalendarEvent, input: CreateEventInput) => void;
  onSelectRange: (
    selection: CalendarSelection,
    releaseDate: string,
    releasePoint: EventAnchorPoint,
  ) => void;
}

function applyFollow(root: HTMLElement | null, position: string) {
  root
    ?.querySelectorAll<HTMLElement>(".time-grid__drag-preview")
    .forEach((preview) => preview.style.setProperty("--follow", position));
}

export function useCalendarManipulation(options: UseCalendarManipulationOptions) {
  const optionsRef = useRef(options);
  const active = useRef<CalendarManipulationSource | null>(null);
  const position = useRef<EventAnchorPoint>({ x: 0, y: 0 });
  const frame = useRef(0);
  const scroll = useRef({ time: 0, remainder: 0, top: 0, left: 0 });
  const boundary = useRef("");
  const target = useRef<HTMLElement | null>(null);
  const releaseActivity = useRef<(() => void) | null>(null);
  const dragOverlay = useRef<ReturnType<typeof createCalendarDragOverlay>>(null);
  const followed = useRef("");
  const shown = useRef<ReturnType<typeof resolve>>(null);
  const rendered = useRef<CalendarManipulationState | null>(null);
  const [state, setState] = useState<CalendarManipulationState | null>(null);

  useLayoutEffect(() => {
    applyFollow(optionsRef.current.rootRef.current, followed.current);
    dragOverlay.current?.markSources();
  }, [state]);

  useEffect(() => {
    optionsRef.current = options;
  });

  function show(next: CalendarManipulationState | null) {
    if (next ? isSameManipulationState(rendered.current, next) : !rendered.current) return;

    rendered.current = next;
    setState(next);
  }

  function mark(cell: HTMLElement | null) {
    if (target.current !== cell) {
      target.current?.removeAttribute("data-drop-target");
      target.current = cell;
    }

    cell?.setAttribute("data-drop-target", "true");
  }

  function stop(save?: () => void) {
    const root = optionsRef.current.rootRef.current;
    const current = active.current;
    const overlay = dragOverlay.current;
    const point = { ...position.current };
    const eventId = current?.kind === "create" ? undefined : current?.event.id;
    const resized =
      root && eventId && current?.kind.startsWith("resize")
        ? findDroppedEvent(root, eventId, point)?.getBoundingClientRect()
        : undefined;

    const miniDate = target.current?.dataset.dropDate ? target.current : null;

    cancelAnimationFrame(frame.current);
    active.current = null;
    dragOverlay.current = null;
    if (eventId) optionsRef.current.onSourceChange(null);

    releaseActivity.current?.();
    releaseActivity.current = null;
    mark(null);

    root?.removeAttribute("data-manipulating");
    root?.removeAttribute("data-drop-invalid");

    if (!save) {
      show(null);
      overlay?.finish("cancel");
      return;
    }

    flushSync(() => {
      show(null);
      save();
    });

    const dropped = root && eventId ? findDroppedEvent(root, eventId, point) : null;

    overlay?.finish("drop", dropped, miniDate?.getBoundingClientRect());

    if (dropped && resized) settleResize(dropped, resized);
    if (optionsRef.current.haptics) tauriHaptics.perform("levelChange");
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

  function follow(cell: HTMLElement | null, minute: number) {
    if (!cell) return;

    followed.current = getGridPosition(minute, readGridRange(cell));
    applyFollow(optionsRef.current.rootRef.current, followed.current);
  }

  function announceBoundary(input: CreateEventInput, resizingEnd: boolean) {
    const value = new Date(resizingEnd ? input.endsAt : input.startsAt);
    const next = `${value.toDateString()} ${value.getHours()}`;
    const crossed = boundary.current !== "" && boundary.current !== next;

    boundary.current = next;

    if (crossed && optionsRef.current.haptics) tauriHaptics.perform("alignment");
  }

  function resolve() {
    const root = optionsRef.current.rootRef.current;
    const current = active.current;

    if (!root || !current) {
      return null;
    }

    const cell = getDropCell(root, position.current);
    const drop = getDropTarget(cell, position.current.y);

    return { cell, drop, ...resolveManipulation(current, drop, optionsRef.current.snapMinutes) };
  }

  function update() {
    const current = active.current;
    const result = resolve();

    if (!current || !result) {
      return;
    }

    shown.current = result;

    const eventId = current.kind === "create" ? null : current.event.id;
    const invalid = !result.input && !result.selection;
    const preview = result.input && eventId ? { ...result.input, id: eventId } : null;

    if (current.kind.startsWith("resize") && result.drop) {
      follow(result.cell, result.drop.minute);
    }

    if (preview) {
      const { timeFormat, dateFormat } = optionsRef.current;
      const date = preview.allDay
        ? calendarDateToLocalDate(preview.startsAt)
        : new Date(preview.startsAt);
      const day = formatFullCalendarDate(date, dateFormat);

      announceBoundary(preview, current.kind === "resize-end");
      dragOverlay.current?.setDestination(
        preview.allDay ? day : `${day}, ${formatClockTime(date, timeFormat)}`,
        result.cell?.dataset.dropDate !== undefined,
      );
      if (!preview.allDay) {
        dragOverlay.current?.setTime(
          `${formatClockTime(date, timeFormat)} – ${formatClockTime(new Date(preview.endsAt), timeFormat)}`,
        );
      }
    }

    if (invalid) dragOverlay.current?.setDestination("Can’t drop here");

    mark(invalid || current.kind === "create" ? null : result.cell);
    optionsRef.current.rootRef.current?.toggleAttribute("data-drop-invalid", invalid);

    show({
      eventId,
      moving: current.kind === "move",
      preview,
      selection: result.selection,
      releaseDate: result.drop?.date ?? null,
      invalid,
    });
  }

  function getPageLeft() {
    const page = optionsRef.current.rootRef.current?.querySelector("[data-pager-current]");
    return page?.getBoundingClientRect().left ?? 0;
  }

  function autoScroll(time: number) {
    const root = optionsRef.current.rootRef.current;
    const container = root?.querySelector<HTMLElement>(".time-grid__scroll");

    if (!active.current) {
      return;
    }

    const elapsed = scroll.current.time ? time - scroll.current.time : 0;
    scroll.current.time = time;

    const bounds = container?.getBoundingClientRect();
    const { x } = position.current;

    if (container && bounds && !(x < bounds.left || x > bounds.right)) {
      const header = container.querySelector<HTMLElement>(".time-grid__header");

      const step = getAutoScrollStep(
        position.current.y,
        bounds.top + (header?.offsetHeight ?? 0),
        bounds.bottom,
      );

      if (step) {
        const { distance, remainder } = getAutoScrollDistance(
          step,
          elapsed,
          scroll.current.remainder,
        );
        scroll.current.remainder = remainder;
        container.scrollTop += distance;
      } else {
        scroll.current.remainder = 0;
      }
    }

    const top = container?.scrollTop ?? 0;
    const left = getPageLeft();

    if (top !== scroll.current.top || left !== scroll.current.left) {
      scroll.current.top = top;
      scroll.current.left = left;
      update();
    }

    frame.current = requestAnimationFrame(autoScroll);
  }

  function start(session: CalendarDragSession) {
    const { rootRef, events, enabled } = optionsRef.current;
    const root = rootRef.current;

    if (!enabled || !root) {
      return;
    }

    const release = applicationOperationLock.begin();
    if (!release) return;
    releaseActivity.current = release;

    const originCell = getDropCell(root, session.origin);
    const origin = getDropTarget(originCell, session.origin.y);
    const originMinute = getColumnMinute(root, session.sourceDate, session.origin.y);
    const grab = { date: session.sourceDate, minute: originMinute ?? 0 };

    if (session.kind === "create") {
      if (!origin || (origin.type === "slot" && originMinute === null)) {
        releaseActivity.current?.();
        releaseActivity.current = null;
        return;
      }

      active.current = { kind: "create", type: origin.type, origin: grab };
    } else {
      const event = events.find((item) => item.id === session.eventId);
      const type = session.kind === "move" ? origin?.type : "slot";

      if (
        !event ||
        !type ||
        !canGrab(event, session.kind, type) ||
        optionsRef.current.isSaving(event.id)
      ) {
        releaseActivity.current?.();
        releaseActivity.current = null;
        return;
      }

      active.current = {
        kind: session.kind,
        event,
        type,
        date: session.sourceDate,
        grabOffset: getGrabOffset(event, grab),
      };
      optionsRef.current.onSourceChange(event);
    }

    if (session.kind === "move") {
      dragOverlay.current = createCalendarDragOverlay(root, session);
    }

    root.setAttribute("data-manipulating", session.kind);
    scroll.current = { time: 0, remainder: 0, top: 0, left: getPageLeft() };
    boundary.current = "";
    update();
    frame.current = requestAnimationFrame(autoScroll);
  }

  function commit() {
    const current = active.current;
    const result = shown.current;
    const releasePoint = { ...position.current };
    const { events, enabled, onCommit, onSelectRange } = optionsRef.current;

    if (!enabled || !current || !result) {
      stop();
      return;
    }

    if (current.kind === "create") {
      stop();

      if (result.selection && result.drop) {
        onSelectRange(result.selection, result.drop.date, releasePoint);
      }

      return;
    }

    const latest = events.find((item) => item.id === current.event.id);

    const { input } = result;

    if (
      input &&
      latest &&
      isSameEventContent(latest, current.event) &&
      !isSameEventContent(input, current.event)
    ) {
      stop(() => onCommit(current.event, input));
    } else {
      stop();
    }
  }

  const onDrag: CalendarDragHandler = (phase, session) => {
    position.current = session.position;

    if (phase === "start") {
      start(session);
    } else if (phase === "move") {
      dragOverlay.current?.move(session.position);
      update();
    } else if (phase === "end") {
      commit();
    } else {
      stop();
    }
  };

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      active.current = null;

      dragOverlay.current?.dispose();
      dragOverlay.current = null;

      releaseActivity.current?.();
      releaseActivity.current = null;
    },
    [],
  );

  return { state, onDrag };
}
