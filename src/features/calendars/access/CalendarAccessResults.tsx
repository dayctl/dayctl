import { Check, CircleAlert, LoaderCircle, Minus } from "lucide-react";

import { Button } from "../../../design-system/components";
import type { Calendar } from "../calendar.types";
import type { AccessResult } from "./useCalendarAccess";

const ICONS = {
  waiting: { icon: LoaderCircle, className: "text-tertiary" },
  shared: { icon: Check, className: "text-success" },
  unchanged: { icon: Minus, className: "text-secondary" },
  failed: { icon: CircleAlert, className: "text-danger" },
};

interface CalendarAccessResultsProps {
  address: string;
  calendars: readonly Calendar[];
  results: ReadonlyMap<string, AccessResult>;
  busy: boolean;
  onRetry: () => void;
}

export function CalendarAccessResults({
  address,
  calendars,
  results,
  busy,
  onRetry,
}: CalendarAccessResultsProps) {
  const failed = [...results.values()].filter(({ status }) => status === "failed").length;

  return (
    <section className="grid gap-1" aria-label={`Results for ${address}`} aria-live="polite">
      <div className="flex min-h-control-compact items-center justify-between gap-2">
        <h3 className="m-0 min-w-0 truncate text-xs font-medium text-secondary">{address}</h3>
        {failed > 0 && (
          <Button size="compact" disabled={busy} onClick={onRetry}>
            Try {failed} again
          </Button>
        )}
      </div>
      <ul className="m-0 grid max-h-40 list-none gap-1 overflow-y-auto p-0">
        {[...results].map(([id, { status, message }]) => {
          const { icon: Icon, className } = ICONS[status];

          return (
            <li key={id} className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2">
              <Icon className={`mt-0.5 size-icon-md ${className}`} aria-hidden="true" />
              <span className="min-w-0 break-words">
                {calendars.find((calendar) => calendar.id === id)?.name}
                <span className="block text-xs text-secondary">{message}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
