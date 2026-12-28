import { useId } from "react";

import { Button, Checkbox } from "../../../design-system/components";
import type { CalendarAccountsController } from "../../accounts/account.types";
import type { Calendar } from "../calendar.types";
import { getCalendarColorStyle } from "../calendarColor";
import { isWritableCalendar } from "../calendarLabels";
import type { CalendarRepository } from "../calendarRepository";
import { useCalendars } from "../useCalendars";

interface AddCalendarSelectionProps {
  accounts: Pick<CalendarAccountsController, "accounts">;
  repository: CalendarRepository;
  known: readonly string[];
  onClose: () => void;
}

export function AddCalendarSelection({
  accounts,
  repository,
  known,
  onClose,
}: AddCalendarSelectionProps) {
  const id = useId();
  const { calendars, loading, error, update } = useCalendars(repository);
  const added = accounts.accounts.filter((account) => !known.includes(account.id));
  const found = calendars.filter((calendar) =>
    added.some((account) => account.id === calendar.accountId),
  );

  const renderCalendar = (calendar: Calendar) => (
    <li key={calendar.id} className="flex min-w-0 items-center gap-2">
      <Checkbox
        id={`${id}-${calendar.id}`}
        aria-label={`Show ${calendar.name}`}
        checked={calendar.visible}
        onCheckedChange={(checked) => void update({ id: calendar.id, visible: checked === true })}
      />
      <label
        htmlFor={`${id}-${calendar.id}`}
        className="flex min-h-control-regular min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm"
      >
        <span
          className="size-2.5 shrink-0 rounded-full bg-[var(--calendar-color)]"
          style={getCalendarColorStyle(calendar.color)}
          aria-hidden="true"
        />
        <span className="min-w-0 truncate">{calendar.name}</span>
        {!isWritableCalendar(calendar) && (
          <span className="ml-auto shrink-0 text-xs text-secondary">Read-only</span>
        )}
      </label>
    </li>
  );

  return (
    <div className="grid gap-3">
      {found.length > 0 ? (
        <ul className="m-0 grid max-h-72 list-none overflow-y-auto p-0" aria-label="Calendars">
          {found.map(renderCalendar)}
        </ul>
      ) : (
        !error && (
          <p className="m-0 text-sm text-secondary" role="status">
            {loading
              ? "Finding calendars…"
              : added.length > 0
                ? "This account has no calendars yet."
                : "This account was already connected. Its calendars are up to date."}
          </p>
        )
      )}
      {error && (
        <p className="m-0 break-words text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button variant="accent" primary onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}
