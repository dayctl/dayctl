import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { flushSync } from "react-dom";

import type { EventAnchorPoint } from "../../events/eventOverlay.types";
import { isSameEventContent } from "../../events/utils/eventMove";
import type { CalendarDragHandler, CalendarDragSession } from "../utils/calendarGesture.types";
import type { CalendarManipulationOptions } from "../utils/calendarManipulationOptions.types";
import type { CalendarManipulationSource } from "../utils/calendarManipulation";
import { isSameManipulationState } from "../utils/calendarManipulationState";
import type { CalendarManipulationState } from "../utils/calendarManipulationState";
import { createManipulationScroller } from "../utils/calendarManipulationScroller";
import {
  createManipulationSource,
  resolveManipulationAt,
} from "../utils/calendarManipulationSource";
import { createManipulationVisuals } from "../utils/calendarManipulationVisuals";
import { applicationOperationLock } from "../../../shared/applicationOperationLock";
import { tauriHaptics } from "../../../platform/tauri/haptics";

export function useCalendarManipulation(options: CalendarManipulationOptions) {
  const optionsRef = useRef(options);
  const active = useRef<CalendarManipulationSource | null>(null);
  const position = useRef<EventAnchorPoint>({ x: 0, y: 0 });
  const releaseActivity = useRef<(() => void) | null>(null);
  const shown = useRef<ReturnType<typeof resolveManipulationAt> | null>(null);
  const rendered = useRef<CalendarManipulationState | null>(null);
  const [visuals] = useState(createManipulationVisuals);
  const [scroller] = useState(createManipulationScroller);
  const [state, setState] = useState<CalendarManipulationState | null>(null);

  useLayoutEffect(() => {
    visuals.refresh(optionsRef.current.rootRef.current);
  }, [state, visuals]);

  useEffect(() => {
    optionsRef.current = options;
  });

  function show(next: CalendarManipulationState | null) {
    if (next ? isSameManipulationState(rendered.current, next) : !rendered.current) return;

    rendered.current = next;
    setState(next);
  }

  function stop(save?: () => void) {
    const { rootRef, haptics, onSourceChange } = optionsRef.current;
    const current = active.current;
    const release = visuals.release(rootRef.current, current, { ...position.current });

    scroller.stop();
    active.current = null;
    if (current && current.kind !== "create") onSourceChange(null);
    releaseActivity.current?.();
    releaseActivity.current = null;

    if (!save) {
      show(null);
      release.cancel();
      return;
    }

    flushSync(() => {
      show(null);
      save();
    });

    release.drop();
    if (haptics) tauriHaptics.perform("levelChange");
  }

  function update() {
    const { rootRef, snapMinutes } = optionsRef.current;
    const root = rootRef.current;
    const current = active.current;

    if (!root || !current) return;

    const result = resolveManipulationAt(root, current, position.current, snapMinutes);
    const eventId = current.kind === "create" ? null : current.event.id;
    const invalid = !result.input && !result.selection;
    const preview = result.input && eventId ? { ...result.input, id: eventId } : null;

    shown.current = result;
    visuals.update(root, current.kind, { ...result, preview, invalid }, optionsRef.current);
    show({
      eventId,
      moving: current.kind === "move",
      preview,
      selection: result.selection,
      releaseDate: result.drop?.date ?? null,
      invalid,
    });
  }

  function start(session: CalendarDragSession) {
    const { rootRef, events, enabled, isSaving, onSourceChange } = optionsRef.current;
    const root = rootRef.current;

    if (!enabled || !root) return;

    const source = createManipulationSource(root, session, events);
    if (!source || (source.kind !== "create" && isSaving(source.event.id))) return;

    const release = applicationOperationLock.begin();
    if (!release) return;

    releaseActivity.current = release;
    active.current = source;
    if (source.kind !== "create") onSourceChange(source.event);

    visuals.begin(root, session);
    scroller.start(rootRef, position, update);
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

    const latest = current.incoming
      ? current.event
      : events.find((item) => item.id === current.event.id);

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
      visuals.move(session.position);
      update();
    } else if (phase === "end") {
      commit();
    } else {
      stop();
    }
  };

  useEffect(
    () => () => {
      scroller.stop();
      active.current = null;
      visuals.dispose();

      releaseActivity.current?.();
      releaseActivity.current = null;
    },
    [scroller, visuals],
  );

  return { state, onDrag };
}
