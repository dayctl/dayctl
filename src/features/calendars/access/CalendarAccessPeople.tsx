import { X } from "lucide-react";

import { IconButton, Select } from "../../../design-system/components";
import type { AccessChange, AccessRule, GrantedRole } from "../calendar.types";
import { ACCESS_ROLES, getRoleLabel, getRuleName } from "./accessRoles";

interface CalendarAccessPeopleProps {
  rules: readonly AccessRule[];
  owner: string | null;
  manageable: boolean;
  notify: boolean;
  busy: boolean;
  onChange: (change: AccessChange) => void;
}

export function CalendarAccessPeople({
  rules,
  owner,
  manageable,
  notify,
  busy,
  onChange,
}: CalendarAccessPeopleProps) {
  const isMe = ({ address }: AccessRule) =>
    owner !== null && address?.toLowerCase() === owner.toLowerCase();

  return (
    <ul
      className="m-0 grid max-h-52 list-none gap-1 overflow-y-auto p-0"
      aria-label="People with access"
    >
      {rules.map((rule) => (
        <li
          key={rule.id}
          className="grid min-h-control-regular min-w-0 grid-cols-[minmax(0,1fr)_9rem_var(--control-compact)] items-center gap-2"
        >
          <span className="flex min-w-0 gap-1.5" title={getRuleName(rule)}>
            <span className="truncate">{getRuleName(rule)}</span>
            {isMe(rule) && <span className="shrink-0 text-secondary">(you)</span>}
          </span>
          {rule.editable && manageable ? (
            <>
              <Select
                size="compact"
                label={`Access for ${getRuleName(rule)}`}
                value={rule.role as GrantedRole}
                options={ACCESS_ROLES}
                disabled={busy}
                onChange={(role) => onChange({ kind: "update", id: rule.id, role, notify })}
              />
              <IconButton
                icon={X}
                size="compact"
                disabled={busy}
                aria-label={`Remove access for ${getRuleName(rule)}`}
                title="Remove access"
                onClick={() => onChange({ kind: "remove", id: rule.id })}
              />
            </>
          ) : (
            <span className="col-span-2 text-secondary">{getRoleLabel(rule.role)}</span>
          )}
        </li>
      ))}
      {rules.length === 0 && <li className="text-secondary">Only you have access.</li>}
    </ul>
  );
}
