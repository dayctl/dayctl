import { useId } from "react";
import type { ReactNode } from "react";
import { ChevronRight, CircleAlert } from "lucide-react";

import { useOptionalCalendarAccounts } from "../../../accounts/hooks/CalendarAccountsProvider";
import { CalendarServiceIcon } from "../../../calendars/CalendarServiceIcon";
import type { CalendarGroup } from "../../../calendars/groupCalendars";
import { getAccountService } from "../../../calendars/setup/calendarServices";

interface CalendarSidebarCalendarGroupProps {
  group: CalendarGroup;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function CalendarSidebarCalendarGroup({
  group,
  expanded,
  onToggle,
  children,
}: CalendarSidebarCalendarGroupProps) {
  const id = useId();
  const { source, calendars } = group;
  const account = useOptionalCalendarAccounts()?.accounts.find(
    (item) => item.id === calendars[0]?.accountId,
  );
  const signedOut = account?.status === "revoked";

  return (
    <div className="calendar-sidebar__group min-w-0" data-calendar-list={`account:${group.id}`}>
      <button
        type="button"
        className="flex min-h-control-compact w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-control border-0 bg-transparent px-1 text-left text-xs font-medium text-secondary hover:bg-surface-hover hover:text-primary focus-visible:bg-focus-background"
        data-region-item
        aria-expanded={expanded}
        aria-controls={id}
        title={group.label}
        onClick={onToggle}
      >
        <ChevronRight
          className="size-icon-sm shrink-0 transition-transform"
          style={{
            transform: expanded ? "rotate(90deg)" : undefined,
          }}
          aria-hidden="true"
        />

        <CalendarServiceIcon
          size="small"
          service={source === "local" ? "local" : getAccountService(source, account?.serverUrl)}
        />

        <span className="min-w-0 truncate">{group.label}</span>

        {signedOut && (
          <span
            className="ml-auto flex shrink-0 text-warning"
            role="img"
            aria-label="Sign in again in Settings"
            title="Sign in again in Settings"
          >
            <CircleAlert className="size-icon-sm" aria-hidden="true" />
          </span>
        )}
      </button>

      <div id={id} hidden={!expanded}>
        {children}
      </div>
    </div>
  );
}
