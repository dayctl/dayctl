import { useLayoutEffect, useRef } from "react";
import { useContext } from "react";

import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatClockMinute, formatDuration, formatMinute } from "../../../../shared/formatters";
import type { TimeFormat } from "../../../../shared/formatters";
import type { CalendarSelectionSegment } from "../../utils/calendarSelection";
import { isValidSelection } from "../../utils/calendarSelection";
import type { TimedCalendarSelection } from "../../utils/calendarSelection";
import { localDateTimeToIso } from "../../../events/utils/eventDate";
import { clipGridInterval, getGridIntervalStyle } from "../../utils/timeGridGeometry";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import { CalendarDraftTitle } from "../CalendarDraft/CalendarDraftTitle";
import { EventEditorContext } from "../../../events/components/EventOverlay/eventEditorContext";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";

interface TimeGridSelectionPreviewProps {
  date: string;
  segment: CalendarSelectionSegment;
  selection: TimedCalendarSelection | null;
  editing: boolean;
  range: TimeGridRange;
}

function getLabel(
  { minute, endMinute, first, last }: CalendarSelectionSegment,
  format: TimeFormat,
): string {
  if (first && last) {
    return `${formatClockMinute(minute, format)} – ${formatClockMinute(endMinute, format)}`;
  }

  if (first) {
    return `${formatClockMinute(minute, format)} –`;
  }

  return last ? `– ${formatClockMinute(endMinute, format)}` : "";
}

export function TimeGridSelectionPreview({
  date,
  segment,
  selection,
  editing,
  range,
}: TimeGridSelectionPreviewProps) {
  const timeFormat = useTimeFormat();
  const editor = useContext(EventEditorContext);
  const calendarColorStyle = useCalendarColorStyle(editor?.values?.calendarId);
  const ref = useRef<HTMLDivElement>(null);

  const interval = clipGridInterval(segment.minute, segment.endMinute, range);
  const style = getGridIntervalStyle(segment.minute, segment.endMinute, range);

  const scrollAnchor = editing && segment.first && style !== null;

  const visibleDuration = interval ? interval.endMinute - interval.startMinute : 0;
  let totalDuration = "";

  if (selection && segment.first && isValidSelection(selection)) {
    try {
      const start = localDateTimeToIso(selection.start.date, formatMinute(selection.start.minute));
      const end = localDateTimeToIso(selection.end.date, formatMinute(selection.end.minute));
      const elapsedMinutes = (Date.parse(end) - Date.parse(start)) / 60_000;

      if (Number.isFinite(elapsedMinutes) && elapsedMinutes > 0) {
        totalDuration = formatDuration(elapsedMinutes);
      }
    } catch {
      totalDuration = "";
    }
  }

  useLayoutEffect(() => {
    if (scrollAnchor && ref.current?.closest('[data-pager-visible="true"], [data-pager-current]')) {
      ref.current.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [scrollAnchor]);

  if (!interval || !style) {
    return null;
  }

  return (
    <div
      ref={ref}
      className="time-grid__selection"
      data-event-draft={editing || undefined}
      data-date={date}
      data-first={segment.first && !interval.clippedStart}
      data-last={segment.last && !interval.clippedEnd}
      data-editing={editing}
      data-compact={visibleDuration < 45}
      aria-hidden="true"
      style={{ ...style, ...calendarColorStyle }}
    >
      {editing && segment.first && (
        <span className="truncate font-semibold">
          <CalendarDraftTitle />
        </span>
      )}

      <span className="truncate tabular-nums">{getLabel(segment, timeFormat)}</span>
      {segment.first && totalDuration && visibleDuration >= 60 && (
        <span className="truncate tabular-nums text-secondary">{totalDuration}</span>
      )}
    </div>
  );
}
