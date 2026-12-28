import { useId } from "react";

import { Button, Checkbox } from "../../../design-system/components";
import { useOptionalCalendarAccounts } from "../../accounts/hooks/CalendarAccountsProvider";
import type { Calendar } from "../calendar.types";
import { getCalendarColorStyle } from "../calendarColor";
import { CalendarPrivacyLink } from "../CalendarPrivacyLink";
import { needsAccessPermission } from "./needsAccessPermission";

interface CalendarAccessSelectionProps {
  calendars: readonly Calendar[];
  selected: readonly string[];
  disabled: boolean;
  onSelect: (ids: string[]) => void;
}

export function CalendarAccessSelection({
  calendars,
  selected,
  disabled,
  onSelect,
}: CalendarAccessSelectionProps) {
  const id = useId();
  const accounts = useOptionalCalendarAccounts();
  const locked = (calendar: Calendar) => needsAccessPermission(calendar, accounts?.accounts ?? []);
  const available = calendars.filter((calendar) => !locked(calendar));
  const all = available.every((calendar) => selected.includes(calendar.id));

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <div className="flex min-h-control-compact items-center justify-between gap-2">
        <legend className="float-left p-0 text-xs font-medium text-secondary">
          Calendars to share
        </legend>
        <Button
          size="compact"
          variant="quiet"
          disabled={disabled || available.length === 0}
          onClick={() => onSelect(all ? [] : available.map((calendar) => calendar.id))}
        >
          {all ? "Clear" : "Select all"}
        </Button>
      </div>
      <ul className="m-0 grid max-h-40 list-none overflow-y-auto p-0">
        {calendars.map((calendar) => (
          <li key={calendar.id} className="flex min-w-0 items-center gap-1.5">
            <Checkbox
              id={`${id}-${calendar.id}`}
              aria-label={`Share ${calendar.name}, ${calendar.accountEmail ?? ""}`}
              checked={selected.includes(calendar.id)}
              disabled={disabled || locked(calendar)}
              onCheckedChange={(checked) =>
                onSelect(
                  checked === true
                    ? [...selected, calendar.id]
                    : selected.filter((item) => item !== calendar.id),
                )
              }
            />
            <label
              htmlFor={`${id}-${calendar.id}`}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"
            >
              <span
                className="size-2.5 shrink-0 rounded-full bg-[var(--calendar-color)]"
                style={getCalendarColorStyle(calendar.color)}
                aria-hidden="true"
              />
              <span className="min-w-0 truncate">{calendar.name}</span>
              <span className="min-w-0 truncate text-xs text-secondary">
                {calendar.accountEmail}
              </span>
            </label>
            {locked(calendar) && calendar.accountId && (
              <Button
                size="compact"
                variant="quiet"
                disabled={Boolean(accounts?.operation)}
                onClick={() => void accounts?.reconnect(calendar.accountId!, true)}
              >
                Allow…
              </Button>
            )}
          </li>
        ))}
      </ul>
      {available.length < calendars.length && (
        <p className="m-0 mt-1 text-xs text-secondary">
          Allow asks Google for permission to see and change who has access to calendars you own,
          and to rename calendars. <CalendarPrivacyLink />
        </p>
      )}
    </fieldset>
  );
}
