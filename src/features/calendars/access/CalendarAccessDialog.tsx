import { useState } from "react";
import type { DialogContentProps } from "@radix-ui/react-dialog";

import { Button, Dialog, Select } from "../../../design-system/components";
import { useOptionalCalendarAccounts } from "../../accounts/hooks/CalendarAccountsProvider";
import type { Calendar } from "../calendar.types";
import { PROVIDER_TEXT } from "../calendarProviders";
import type { CalendarRepository } from "../calendarRepository";
import { useCalendarSharing } from "../useCalendarSharing";
import { CalendarAccessInvite } from "./CalendarAccessInvite";
import { CalendarAccessPeople } from "./CalendarAccessPeople";
import { CalendarAccessPermission } from "./CalendarAccessPermission";
import { CalendarAccessResults } from "./CalendarAccessResults";
import { needsAccessPermission } from "./needsAccessPermission";
import { useCalendarAccess } from "./useCalendarAccess";

const NO_CALENDARS: readonly Calendar[] = [];

export interface CalendarAccessDialogProps {
  calendar: Calendar;
  title?: string;
  others?: readonly Calendar[];
  selected?: readonly string[];
  access: NonNullable<CalendarRepository["access"]>;
  onClose: () => void;
  onCloseAutoFocus: DialogContentProps["onCloseAutoFocus"];
}

export function CalendarAccessDialog({
  calendar,
  title = `Share ${calendar.name}`,
  others = NO_CALENDARS,
  selected: initial = [calendar.id],
  access,
  onClose,
  onCloseAutoFocus,
}: CalendarAccessDialogProps) {
  const accounts = useOptionalCalendarAccounts()?.accounts ?? [];
  const canManage = useCalendarSharing("manageAccess");
  const [viewed, setViewed] = useState(calendar.id);
  const [chosen, setChosen] = useState<readonly string[]>(initial);
  const [notify, setNotify] = useState(true);
  const manageable = canManage(calendar);
  const calendars = manageable
    ? [calendar, ...others.filter((item) => item.id !== calendar.id && canManage(item))]
    : [calendar];
  const shown = calendars.find(({ id }) => id === viewed) ?? calendar;
  const isLocked = (item: Calendar) => needsAccessPermission(item, accounts);
  const selected = chosen.filter((id) =>
    calendars.some((item) => item.id === id && !isLocked(item)),
  );
  const needsPermission = calendars.every(isLocked) || (!others.length && isLocked(calendar));
  const { rules, error, busy, results, invitation, change, share, retry } = useCalendarAccess(
    access,
    shown.id,
    !isLocked(shown),
  );
  const text = calendar.source === "local" ? null : PROVIDER_TEXT[calendar.source];

  return (
    <Dialog
      open
      title={title}
      description={
        needsPermission
          ? "dayctl needs your permission to manage Google calendars. It lets dayctl change who has access and rename calendars you own."
          : manageable
            ? `Changes apply in ${text?.service} right away.`
            : `Sharing can only be changed ${text?.place ?? "in the calendar's own app"}.`
      }
      showCloseButton={false}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      {needsPermission ? (
        <CalendarAccessPermission accountId={calendar.accountId} onClose={onClose} />
      ) : (
        <div className="grid gap-4 text-sm">
          {manageable && (
            <CalendarAccessInvite
              calendars={calendars}
              selected={selected}
              notify={notify}
              busy={busy}
              onNotifyChange={setNotify}
              onSelect={setChosen}
              onShare={(next) => share(selected, next)}
            />
          )}
          {invitation && results.size > 0 && (
            <CalendarAccessResults
              address={invitation.address}
              calendars={calendars}
              results={results}
              busy={busy}
              onRetry={retry}
            />
          )}
          <section className="grid gap-1" aria-label={`Access to ${shown.name}`}>
            <div className="flex min-h-control-compact items-center justify-between gap-2">
              <h3 className="m-0 min-w-0 truncate text-xs font-medium text-secondary">
                People with access
              </h3>
              {calendars.length > 1 && (
                <Select
                  size="compact"
                  label="Show access to"
                  value={shown.id}
                  options={calendars.map(({ id, name }) => ({ value: id, label: name }))}
                  onChange={setViewed}
                />
              )}
            </div>
            {rules ? (
              <CalendarAccessPeople
                rules={rules}
                owner={shown.accountEmail}
                manageable={manageable}
                notify={notify}
                busy={busy}
                onChange={(next) => void change(next)}
              />
            ) : (
              !error && (
                <p className="m-0 text-secondary" role="status">
                  {isLocked(shown)
                    ? "Allow access to this account to see who can use this calendar."
                    : "Loading who has access…"}
                </p>
              )
            )}
            {error && (
              <p className="m-0 break-words text-danger" role="alert">
                {error}
              </p>
            )}
          </section>
          <div className="flex justify-end">
            <Button disabled={busy} onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
