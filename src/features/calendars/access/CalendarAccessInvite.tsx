import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Select } from "../../../design-system/components";
import type { Calendar, GrantedRole } from "../calendar.types";
import { ACCESS_ROLES } from "./accessRoles";
import { CalendarAccessNotify } from "./CalendarAccessNotify";
import { CalendarAccessSelection } from "./CalendarAccessSelection";
import type { AccessInvitation } from "./useCalendarAccess";

interface CalendarAccessInviteProps {
  calendars: readonly Calendar[];
  selected: readonly string[];
  notify: boolean;
  busy: boolean;
  onNotifyChange: (notify: boolean) => void;
  onSelect: (ids: string[]) => void;
  onShare: (invitation: AccessInvitation) => Promise<boolean>;
}

export function CalendarAccessInvite({
  calendars,
  selected,
  notify,
  busy,
  onNotifyChange,
  onSelect,
  onShare,
}: CalendarAccessInviteProps) {
  const [address, setAddress] = useState("");
  const [role, setRole] = useState<GrantedRole>("reader");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || selected.length === 0) return;
    if (await onShare({ address: address.trim(), role, notify })) setAddress("");
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      <div className="grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-2 compact:grid-cols-1">
        <Input
          type="email"
          aria-label="Email address"
          placeholder="person@example.com"
          required
          value={address}
          disabled={busy}
          onChange={(event) => setAddress(event.target.value)}
        />
        <Select
          label="Access for the new person"
          value={role}
          options={ACCESS_ROLES}
          disabled={busy}
          onChange={setRole}
        />
      </div>
      {calendars.length > 1 && (
        <CalendarAccessSelection
          calendars={calendars}
          selected={selected}
          disabled={busy}
          onSelect={onSelect}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CalendarAccessNotify checked={notify} disabled={busy} onChange={onNotifyChange} />
        <Button type="submit" variant="accent" disabled={busy || selected.length === 0}>
          {selected.length > 1 ? `Share ${selected.length} calendars` : "Share"}
        </Button>
      </div>
    </form>
  );
}
