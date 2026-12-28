import type { KeyboardEvent } from "react";

import { CalendarServiceIcon } from "../CalendarServiceIcon";
import type { SetupService, SetupServiceId } from "./calendarServices";
import { moveChoice } from "./moveChoice";

interface AddCalendarChoiceProps {
  services: readonly SetupService[];
  loading: boolean;
  disabled: boolean;
  onChoose: (id: SetupServiceId) => void;
}

export function AddCalendarChoice({
  services,
  loading,
  disabled,
  onChoose,
}: AddCalendarChoiceProps) {
  const accounts = services.filter(({ account }) => account);
  const others = services.filter(({ account }) => !account);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (moveChoice(event.currentTarget, event.key)) event.preventDefault();
  }

  const renderList = (label: string, items: readonly SetupService[], columns: string) => (
    <section className="min-w-0">
      <h3 className="m-0 mb-1 px-2 text-xs font-medium text-secondary">{label}</h3>
      <ul className={`m-0 grid list-none gap-0.5 p-0 ${columns}`} aria-label={label}>
        {items.map(({ id, label: name, note }) => (
          <li key={id} className={id === "caldav" ? "col-span-full" : "min-w-0"}>
            <button
              type="button"
              className="group flex min-h-control-touch w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-control border-0 bg-transparent px-2 text-left text-sm text-primary hover:bg-surface-hover focus-visible:bg-focus-background disabled:cursor-not-allowed disabled:opacity-50"
              disabled={disabled}
              onClick={() => onChoose(id)}
            >
              <CalendarServiceIcon service={id} />
              <span className="grid min-w-0">
                <span className="truncate">{name}</span>
                {note && (
                  <span className="text-xs text-secondary group-hover:text-primary group-focus-visible:text-primary">
                    {note}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="-mx-2 grid gap-4" onKeyDown={handleKeyDown}>
      {accounts.length > 0 && renderList("Connect an account", accounts, "grid-cols-2")}
      {renderList(
        accounts.length > 0 ? "Add without an account" : "Add a calendar",
        others,
        "grid-cols-1",
      )}
      {(loading || disabled) && (
        <p className="m-0 px-2 text-xs text-secondary" role="status">
          {disabled ? "Another account operation is still running." : "Checking accounts…"}
        </p>
      )}
    </div>
  );
}
