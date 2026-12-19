import { useDateFormat } from "../../app/preferences/useDateFormat";
import { useTimeFormat } from "../../app/preferences/useTimeFormat";
import { formatCalendarDate } from "../../shared/dateFormat";
import { formatClockTime, formatEventTitle } from "../../shared/formatters";
import { X } from "lucide-react";
import { IconButton } from "../../design-system/components";
import type { ConflictEvent, ConflictResolution, SyncConflict } from "./account.types";
import { choiceLabel } from "./syncConflictText";

export function choices(conflict: SyncConflict): ConflictResolution[] {
  if (conflict.summary.state === "failed") return ["retry"];
  if (conflict.summary.state !== "open") return [];
  return [
    ...(conflict.canKeepLocal ? (["keepLocal"] as const) : []),
    ...(conflict.canUseRemote ? (["useRemote"] as const) : []),
    ...(conflict.canKeepBoth ? (["keepBoth"] as const) : []),
  ];
}

export function ConflictHeading({
  conflict,
  busy,
  onClose,
}: {
  conflict: SyncConflict;
  busy: boolean;
  onClose: () => void;
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <h2 className="m-0 truncate text-sm font-semibold">
          {formatEventTitle(conflict.summary.title)}
        </h2>
        <p className="m-0 mt-0.5 truncate text-xs text-secondary">
          {conflict.summary.calendarName} · {conflict.summary.accountEmail}
        </p>
        {conflict.moveDestination && (
          <p className="m-0 mt-0.5 truncate text-xs text-secondary">
            Move to {conflict.moveDestination}
          </p>
        )}
      </div>
      <IconButton
        icon={X}
        size="compact"
        aria-label="Close conflict details"
        disabled={busy}
        onClick={onClose}
      />
    </div>
  );
}

export function ResolutionChoiceList({
  options,
  choice,
  focusedChoice,
  busy,
  primaryHint,
  onFocus,
  onChoose,
}: {
  options: ConflictResolution[];
  choice: ConflictResolution | null;
  focusedChoice: ConflictResolution | null;
  busy: boolean;
  primaryHint: string | null;
  onFocus: (choice: ConflictResolution) => void;
  onChoose: (choice: ConflictResolution) => void;
}) {
  if (!options.length) return null;
  return (
    <div role="group" aria-label="Resolution choices" className="mt-2 grid gap-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          data-choice={option}
          className="ds-menu-item w-full justify-between border-0 bg-transparent text-left"
          aria-pressed={choice === option}
          aria-keyshortcuts={choice === option ? "Meta+Enter Control+Enter" : undefined}
          disabled={busy}
          data-highlighted={focusedChoice === option || undefined}
          onFocus={() => onFocus(option)}
          onClick={() => onChoose(option)}
        >
          <span>{choiceLabel(option)}</span>
          {choice === option && primaryHint && (
            <kbd className="ds-context-menu__shortcut shrink-0" aria-hidden="true">
              {primaryHint}
            </kbd>
          )}
        </button>
      ))}
    </div>
  );
}

export function ConflictDifferences({ conflict }: { conflict: SyncConflict }) {
  const rows = differenceRows(conflict, useDateFormat(), useTimeFormat());
  return (
    <div className="mt-3 grid gap-2" aria-label="Relevant differences">
      {rows.map(({ label, local, remote }) => (
        <div
          key={label}
          className="grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-2 text-xs"
        >
          <span className="text-secondary">{label}</span>
          <span className="break-words">{local}</span>
          <span className="break-words">{remote}</span>
        </div>
      ))}
    </div>
  );
}

function differenceRows(
  conflict: SyncConflict,
  dateFormat: ReturnType<typeof useDateFormat>,
  timeFormat: ReturnType<typeof useTimeFormat>,
) {
  if (conflict.localDeleted || conflict.remoteDeleted) {
    return [
      {
        label: "Status",
        local: conflict.localDeleted ? "Deleted" : "Available",
        remote: conflict.remoteDeleted ? "Deleted" : "Available",
      },
    ];
  }
  const local = conflict.local;
  const remote = conflict.remote;
  const rows = [];
  if (local?.title !== remote?.title) {
    rows.push({
      label: "Title",
      local: formatEventTitle(local?.title ?? ""),
      remote: formatEventTitle(remote?.title ?? ""),
    });
  }
  if (local && remote && timeKey(local) !== timeKey(remote)) {
    rows.push({
      label: "Time",
      local: eventTime(local, dateFormat, timeFormat),
      remote: eventTime(remote, dateFormat, timeFormat),
    });
  }
  if (local?.location !== remote?.location) {
    rows.push({
      label: "Location",
      local: local?.location ?? "None",
      remote: remote?.location ?? "None",
    });
  }
  if (local?.description !== remote?.description) {
    rows.push({
      label: "Description",
      local: local?.description ?? "None",
      remote: remote?.description ?? "None",
    });
  }
  return rows;
}

function timeKey(event: ConflictEvent): string {
  return `${event.allDay}:${event.startsAt}:${event.endsAt}`;
}

function eventTime(
  event: ConflictEvent,
  dateFormat: ReturnType<typeof useDateFormat>,
  timeFormat: ReturnType<typeof useTimeFormat>,
): string {
  const start = formatCalendarDate(event.startsAt.slice(0, 10), dateFormat);
  const end = formatCalendarDate(event.endsAt.slice(0, 10), dateFormat);
  if (event.allDay) return start === end ? start : `${start}–${end}`;
  const startTime = formatClockTime(new Date(event.startsAt), timeFormat);
  const endTime = formatClockTime(new Date(event.endsAt), timeFormat);
  return `${start} ${startTime}–${end === start ? "" : `${end} `}${endTime}`;
}
