import { Repeat } from "lucide-react";
import { useId } from "react";

import { useDateFormat } from "../../../app/preferences/useDateFormat";
import { useTimeFormat } from "../../../app/preferences/useTimeFormat";
import { Checkbox } from "../../../design-system/components";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { formatLocalDate } from "../../../shared/dateFormat";
import { formatClockTime, formatEventTitle } from "../../../shared/formatters";
import type { ImportedEvent, ImportPreview } from "./transfer.types";

const STATES: Readonly<Record<ImportedEvent["state"], string>> = {
  new: "New",
  existing: "Already added",
  similar: "Looks the same",
};

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

interface AddCalendarImportPreviewProps {
  preview: ImportPreview;
  service: string | null;
  includeSimilar: boolean;
  confirmedUpload: boolean;
  onIncludeSimilarChange: (value: boolean) => void;
  onConfirmedUploadChange: (value: boolean) => void;
}

export function AddCalendarImportPreview({
  preview,
  service,
  includeSimilar,
  confirmedUpload,
  onIncludeSimilarChange,
  onConfirmedUploadChange,
}: AddCalendarImportPreviewProps) {
  const dateFormat = useDateFormat();
  const timeFormat = useTimeFormat();
  const total = preview.newCount + preview.existingCount + preview.similarCount;
  const summary = [
    `${preview.newCount} new`,
    preview.existingCount > 0 && `${preview.existingCount} already in this calendar`,
    preview.skippedCount > 0 && `${preview.skippedCount} cannot be imported`,
  ]
    .filter(Boolean)
    .join(", ");

  function formatStart({ allDay, startsAt }: ImportedEvent) {
    const start = allDay ? calendarDateToLocalDate(startsAt) : new Date(startsAt);
    const date = formatLocalDate(start, dateFormat);

    return allDay ? date : `${date} ${formatClockTime(start, timeFormat)}`;
  }

  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <p className="m-0" role="status">
        {total + preview.skippedCount === 0 ? "This file has no events." : `${summary}.`}
      </p>
      {preview.events.length > 0 && (
        <ul
          className="m-0 max-h-52 list-none overflow-y-auto overscroll-contain rounded-control bg-surface-muted p-1"
          aria-label="Events in this file"
          tabIndex={0}
        >
          {preview.events.map((event, index) => (
            <li
              key={index}
              data-state={event.state}
              className="grid min-h-control-compact min-w-0 grid-cols-[minmax(0,1fr)_auto_7rem] items-center gap-3 px-2 data-[state=existing]:text-secondary"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{formatEventTitle(event.title)}</span>
                {event.repeats && (
                  <Repeat className="size-icon-sm shrink-0 text-tertiary" aria-label="Repeats" />
                )}
              </span>
              <span className="whitespace-nowrap text-xs tabular-nums text-secondary">
                {formatStart(event)}
              </span>
              <span className="text-xs text-secondary">{STATES[event.state]}</span>
            </li>
          ))}
        </ul>
      )}
      {total > preview.events.length && (
        <p className="m-0 text-xs text-secondary">
          The first {preview.events.length} of {total} events are listed.
        </p>
      )}
      {preview.skipped.length > 0 && (
        <details className="text-xs text-secondary">
          <summary className="cursor-pointer">
            {plural(preview.skippedCount, "event")} cannot be imported
          </summary>
          <ul className="mb-0 mt-1 max-h-32 overflow-y-auto pl-4">
            {preview.skipped.map(({ label, reason }, index) => (
              <li key={index}>
                {label}: {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {preview.guestCount > 0 && (
        <p className="m-0 text-xs text-secondary">
          {plural(preview.guestCount, "event")} {preview.guestCount === 1 ? "has" : "have"} guests.
          Guests are left out and nobody is notified.
        </p>
      )}
      {preview.similarCount > 0 && (
        <AddCalendarImportPreviewCheck
          checked={includeSimilar}
          label={`Also add ${plural(preview.similarCount, "event")} with the same title and time as one you have`}
          onChange={onIncludeSimilarChange}
        />
      )}
      {preview.synced && (
        <AddCalendarImportPreviewCheck
          checked={confirmedUpload}
          label={`Upload these events to ${service ?? "the calendar server"}`}
          onChange={onConfirmedUploadChange}
        />
      )}
    </div>
  );
}

function AddCalendarImportPreviewCheck({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();

  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        aria-label={label}
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <label htmlFor={id} className="cursor-pointer">
        {label}
      </label>
    </div>
  );
}
