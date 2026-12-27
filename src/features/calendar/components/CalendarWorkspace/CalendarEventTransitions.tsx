import { Component } from "react";
import type { ReactNode } from "react";

import { isMotionEnabled, playMotion } from "../../../../shared/motion";
import type { CalendarEvent } from "../../../events/event.types";
import { cloneEventElement } from "../../utils/eventGhost";

const MAXIMUM_CHANGES = 7;

interface CalendarEventTransitionsProps {
  events: readonly CalendarEvent[];
  scope: string;
  children: ReactNode;
}

interface EventGhost {
  element: HTMLElement;
  bounds: DOMRect;
}

interface EventChange {
  added: string[];
  ghosts: EventGhost[];
}

function findEvents(id: string) {
  return [
    ...document.querySelectorAll<HTMLElement>(
      `.calendar-gestures [data-pager-visible="true"] [data-event-id="${CSS.escape(id)}"][data-gesture="event"]`,
    ),
  ];
}

function missingFrom(events: readonly CalendarEvent[], others: readonly CalendarEvent[]) {
  const ids = new Set(others.map(({ id }) => id));

  return events.filter(({ id }) => !ids.has(id)).map(({ id }) => id);
}

export class CalendarEventTransitions extends Component<CalendarEventTransitionsProps> {
  getSnapshotBeforeUpdate(previous: CalendarEventTransitionsProps): EventChange | null {
    const { events, scope } = this.props;

    if (previous.events === events || previous.scope !== scope || !isMotionEnabled()) return null;

    const added = missingFrom(events, previous.events);
    const removed = missingFrom(previous.events, events);
    const count = added.length + removed.length;

    if (!count || count > MAXIMUM_CHANGES || (added.length && removed.length)) return null;

    return {
      added,
      ghosts: removed.flatMap(findEvents).map((source) => ({
        element: cloneEventElement(source),
        bounds: source.getBoundingClientRect(),
      })),
    };
  }

  componentDidUpdate(_: CalendarEventTransitionsProps, __: object, change: EventChange | null) {
    change?.added
      .flatMap(findEvents)
      .forEach((element) =>
        playMotion(element, [{ opacity: 0, scale: "0.92" }, {}], "create", "spring"),
      );

    change?.ghosts.forEach(({ element, bounds }) => {
      element.classList.add("calendar-event-ghost");
      element.style.translate = `${bounds.x}px ${bounds.y}px`;
      element.style.width = `${bounds.width}px`;
      element.style.height = `${bounds.height}px`;
      document.body.append(element);

      const animation = playMotion(element, [{}, { opacity: 0, scale: "0.92" }], "remove", "exit");

      if (!animation) {
        element.remove();
        return;
      }

      animation.onfinish = animation.oncancel = () => element.remove();
    });
  }

  render() {
    return this.props.children;
  }
}
