import { Check, CircleHelp, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { Invitation } from "../../repositories/eventRepository";
import {
  describeAttendees,
  describePerson,
  getInitials,
  RESPONSE_LABELS,
} from "../../utils/invitation";

const RESPONSE_ICONS: Partial<Record<string, { icon: LucideIcon; className: string }>> = {
  accepted: { icon: Check, className: "text-success" },
  tentative: { icon: CircleHelp, className: "text-warning" },
  declined: { icon: X, className: "text-danger" },
};

export function EventDetailsGuests({ attendees }: Pick<Invitation, "attendees">) {
  return (
    <details className="min-w-0 flex-1">
      <summary className="cursor-pointer rounded-sm focus-visible:bg-focus-background">
        {describeAttendees(attendees)}
      </summary>
      <ul className="mb-0 mt-1 grid max-h-40 list-none gap-1 overflow-y-auto p-0">
        {attendees.map((attendee, index) => {
          const response = RESPONSE_ICONS[attendee.response];

          return (
            <li
              key={index}
              className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2"
            >
              <span
                className="grid size-6 place-items-center rounded-full bg-accent-subtle text-[10px] font-semibold text-primary"
                aria-hidden="true"
              >
                {getInitials(attendee)}
              </span>
              <span className="truncate" title={attendee.email ?? undefined}>
                {describePerson(attendee)}
                {attendee.optional && <span className="text-secondary"> (optional)</span>}
              </span>
              <span className="flex shrink-0 items-center gap-1 text-secondary">
                {response && (
                  <response.icon
                    className={`size-icon-sm ${response.className}`}
                    aria-hidden="true"
                  />
                )}
                {RESPONSE_LABELS[attendee.response] ?? "No answer"}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
