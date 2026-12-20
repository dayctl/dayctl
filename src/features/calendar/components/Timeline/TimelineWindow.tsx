import { useLayoutEffect, useRef } from "react";
import type { CSSProperties, FocusEvent, KeyboardEvent, ReactNode } from "react";

import type { CalendarEvent } from "../../../events/event.types";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { TimelineEvent } from "./TimelineEvent";
import { getTimelineState } from "./timelineEvents";
import { formatTimelineDay } from "./timelineFormat";
import { useTimelineWindow } from "./useTimelineWindow";
import type { TimelineItem } from "./timelineLayout";

interface TimelineWindowProps {
  items: readonly TimelineItem[];
  selectedEventId: string | null;
  now: Date;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

type Observe = (element: Element, key: string) => () => void;

function TimelineWindowItem({
  as: Tag,
  itemKey,
  observe,
  style,
  children,
}: {
  as: "h3" | "li";
  itemKey: string;
  observe: Observe;
  style: CSSProperties;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement & HTMLLIElement>(null);

  useLayoutEffect(
    () => (ref.current ? observe(ref.current, itemKey) : undefined),
    [itemKey, observe],
  );

  return (
    <Tag ref={ref} className="absolute inset-x-0 m-0 list-none p-0" style={style}>
      {children}
    </Tag>
  );
}

function getEventKey(target: EventTarget | null) {
  return (target as HTMLElement | null)?.closest<HTMLElement>("[data-timeline-event]")?.dataset
    .timelineEvent;
}

export function TimelineWindow({
  items,
  selectedEventId,
  now,
  onSelectEvent,
}: TimelineWindowProps) {
  const dateFormat = useDateFormat();
  const { containerRef, layout, rendered, observe, rememberFocus, focusItem, indices } =
    useTimelineWindow(items, selectedEventId);

  function handleFocus(event: FocusEvent<HTMLDivElement>) {
    const key = getEventKey(event.target);

    if (key) rememberFocus(key);
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      rememberFocus(null, event.relatedTarget === null);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;

    const key = getEventKey(event.target);
    const index = key === undefined ? undefined : indices.get(key);

    if (index === undefined) return;

    const step = event.shiftKey ? -1 : 1;
    let next = index + step;

    while (items[next] && items[next].kind !== "event") next += step;

    if (!items[next]) return;

    const mounted = event.currentTarget.querySelector(
      `[data-timeline-event="${CSS.escape(items[next].key)}"]`,
    );

    if (mounted) return;

    event.preventDefault();
    focusItem(next);
  }

  const sections: { heading: number; rows: number[] }[] = [];

  for (const index of rendered) {
    let section = sections[sections.length - 1];
    const heading = items[index].kind === "heading" ? index : findHeading(items, index);

    if (!section || section.heading !== heading) {
      section = { heading, rows: [] };
      sections.push(section);
    }

    if (items[index].kind === "event") section.rows.push(index);
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      style={{ height: layout.total }}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    >
      {sections.map(({ heading, rows }) => {
        const item = items[heading];

        if (item.kind !== "heading") return null;

        const origin = layout.offsets[heading];
        const end = findSectionEnd(items, heading);

        return (
          <section
            key={item.key}
            className="absolute inset-x-0"
            style={{ top: origin, height: layout.offsets[end] - origin - items[end - 1].gap }}
          >
            <TimelineWindowItem as="h3" itemKey={item.key} observe={observe} style={{ top: 0 }}>
              <span className="block px-1 text-xs font-medium text-secondary">
                {formatTimelineDay(item.group.date, undefined, dateFormat)}
              </span>
            </TimelineWindowItem>

            <ul className="m-0 list-none p-0" hidden={rows.length === 0}>
              {rows.map((index) => {
                const row = items[index];

                if (row.kind !== "event") return null;

                return (
                  <TimelineWindowItem
                    key={row.key}
                    as="li"
                    itemKey={row.key}
                    observe={observe}
                    style={{ top: layout.offsets[index] - origin }}
                  >
                    <TimelineEvent
                      event={row.row.event}
                      occurrenceDate={row.row.occurrenceDate}
                      selected={row.row.event.id === selectedEventId}
                      state={getTimelineState(row.row.event, now)}
                      onSelect={onSelectEvent}
                    />
                  </TimelineWindowItem>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function findHeading(items: readonly TimelineItem[], index: number) {
  let heading = index;

  while (heading > 0 && items[heading].kind !== "heading") heading -= 1;

  return heading;
}

function findSectionEnd(items: readonly TimelineItem[], heading: number) {
  let end = heading + 1;

  while (end < items.length && items[end].kind !== "heading") end += 1;

  return end;
}
