import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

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
import { createCalendarDragOverlay } from "../utils/calendarDragOverlay";

export type { CalendarManipulationState } from "../utils/calendarManipulationState";

interface UseCalendarManipulationOptions {
  rootRef: RefObject<HTMLElement | null>;
  events: readonly CalendarEvent[];
  enabled: boolean;
  onCommit: (before: CalendarEvent, input: CreateEventInput) => void;
  onSelectRange: (
    selection: CalendarSelection,
    releaseDate: string,
    releasePoint: EventAnchorPoint,
  ) => void;
}

export function useCalendarManipulation(options: UseCalendarManipulationOptions) {
  const optionsRef = useRef(options);
  const active = useRef<CalendarManipulationSource | null>(null);
  const position = useRef<EventAnchorPoint>({ x: 0, y: 0 });
  const frame = useRef(0);
  const target = useRef<HTMLElement | null>(null);
  const releaseActivity = useRef<(() => void) | null>(null);
  const dragOverlay = useRef<ReturnType<typeof createCalendarDragOverlay>>(null);
  const [state, setState] = useState<CalendarManipulationState | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  });

  function mark(cell: HTMLElement | null) {
    if (target.current !== cell) {
      target.current?.removeAttribute("data-drop-target");
      target.current = cell;
    }

    cell?.setAttribute("data-drop-target", "true");
  }

  function stop(outcome: "drop" | "cancel" = "cancel") {
    cancelAnimationFrame(frame.current);
    active.current = null;

    dragOverlay.current?.finish(outcome);
    dragOverlay.current = null;

    releaseActivity.current?.();
    releaseActivity.current = null;
    mark(null);

    optionsRef.current.rootRef.current?.removeAttribute("data-manipulating");
    optionsRef.current.rootRef.current?.removeAttribute("data-drop-invalid");

    setState(null);
  }

  function resolve() {
    const root = optionsRef.current.rootRef.current;
    const current = active.current;

    if (!root || !current) {
      return null;
    }

    const cell = getDropCell(root, position.current);
    const drop = getDropTarget(cell, position.current.y);

    return { cell, drop, ...resolveManipulation(current, drop) };
  }

  function update() {
    const current = active.current;
    const result = resolve();

    if (!current || !result) {
      return;
    }

    const eventId = current.kind === "create" ? null : current.event.id;
    const invalid = !result.input && !result.selection;
    const preview = result.input && eventId ? { ...result.input, id: eventId } : null;

    mark(invalid || current.kind === "create" ? null : result.cell);
    optionsRef.current.rootRef.current?.toggleAttribute("data-drop-invalid", invalid);

    const next: CalendarManipulationState = {
      eventId,
      preview,
      selection: result.selection,
      releaseDate: result.drop?.date ?? null,
      invalid,
    };

    setState((previous) => (isSameManipulationState(previous, next) ? previous : next));
  }

  function autoScroll() {
    const root = optionsRef.current.rootRef.current;
    const container = root?.querySelector<HTMLElement>(".time-grid__scroll");

    if (!active.current) {
      return;
    }

    dragOverlay.current?.move(position.current);

    if (container) {
      const bounds = container.getBoundingClientRect();
      const header = container.querySelector<HTMLElement>(".time-grid__header");

      const step = getAutoScrollStep(
        position.current.y,
        bounds.top + (header?.offsetHeight ?? 0),
        bounds.bottom,
      );

      const before = container.scrollTop;

      if (step) {
        container.scrollTop += step;
      }

      if (container.scrollTop !== before) {
        update();
      }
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

      if (!event || !type || !canGrab(event, session.kind, type)) {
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
    }

    if (session.kind === "move") {
      dragOverlay.current = createCalendarDragOverlay(root, session);
    }

    root.setAttribute("data-manipulating", "true");
    update();
    frame.current = requestAnimationFrame(autoScroll);
  }

  function commit() {
    const current = active.current;
    const result = resolve();
    const releasePoint = { ...position.current };
    const { events, enabled, onCommit, onSelectRange } = optionsRef.current;

    stop(enabled && current && result && (result.input || result.selection) ? "drop" : "cancel");

    if (!enabled || !current || !result) {
      return;
    }

    if (current.kind === "create") {
      if (result.selection && result.drop) {
        onSelectRange(result.selection, result.drop.date, releasePoint);
      }

      return;
    }

    const latest = events.find((item) => item.id === current.event.id);

    if (
      result.input &&
      latest &&
      isSameEventContent(latest, current.event) &&
      !isSameEventContent(result.input, current.event)
    ) {
      onCommit(current.event, result.input);
    }
  }

  const onDrag: CalendarDragHandler = (phase, session) => {
    position.current = session.position;

    if (phase === "start") {
      start(session);
    } else if (phase === "move") {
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
