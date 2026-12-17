import { LogIn, MoreHorizontal, RefreshCw, Server } from "lucide-react";

import type { AccountOperation, CalendarAccount } from "../../../accounts/account.types";
import { Button, DropdownMenu } from "../../../../design-system/components";
import { SettingsAccountsStatus } from "./SettingsAccountsStatus";
import { SettingsAccountsGoogleIcon } from "./SettingsAccountsGoogleIcon";

interface SettingsAccountsItemProps {
  account: CalendarAccount;
  operation: AccountOperation | null;
  onSync: (accountId: string) => void;
  onReconnect: (accountId: string) => void;
  onDisconnect: (account: CalendarAccount) => void;
  onReviewConflicts: (accountId: string) => void;
}

export function SettingsAccountsItem({
  account,
  operation,
  onSync,
  onReconnect,
  onDisconnect,
  onReviewConflicts,
}: SettingsAccountsItemProps) {
  const syncing = operation?.kind === "sync" && operation.accountId === account.id;

  const reconnecting = operation?.kind === "reconnect" && operation.accountId === account.id;

  const disconnecting = operation?.kind === "disconnect" && operation.accountId === account.id;

  const busy = operation !== null;
  const calDav = account.provider === "caldav";
  const requiresReconnect = account.status === "revoked";
  const canReconnect = requiresReconnect || account.status === "attention";

  return (
    <article
      className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)] items-start gap-x-2 gap-y-2 py-3"
      aria-label={`${account.email} ${calDav ? "CalDAV" : "Google"} account`}
    >
      <div className="flex items-center justify-center pt-0.5">
        {calDav ? (
          <Server className="size-icon-md text-secondary" aria-hidden="true" />
        ) : (
          <SettingsAccountsGoogleIcon />
        )}
      </div>

      <div className="flex min-w-0 items-center gap-1">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-sm font-medium leading-tight text-primary">
            {calDav ? "CalDAV" : "Google Calendar"}
          </p>

          <p className="m-0 mt-0.5 truncate text-xs text-secondary" title={account.email}>
            {account.email}
          </p>
        </div>

        <DropdownMenu
          icon={MoreHorizontal}
          triggerAriaLabel={`Actions for ${account.email}`}
          disabled={busy}
          items={[
            ...(canReconnect && !requiresReconnect
              ? [
                  {
                    label: "Reconnect",
                    onSelect: () => onReconnect(account.id),
                  },
                ]
              : []),
            {
              label: "Disconnect",
              destructive: true,
              separatorBefore: canReconnect && !requiresReconnect,
              onSelect: () => onDisconnect(account),
            },
          ]}
        />
      </div>

      <div className="col-start-2 grid min-w-0 gap-2">
        <SettingsAccountsStatus
          account={account}
          syncing={syncing}
          reconnecting={reconnecting}
          disconnecting={disconnecting}
        />

        {account.conflictCount > 0 && (
          <Button
            size="compact"
            variant="quiet"
            className="w-full !justify-start !px-0"
            onClick={() => onReviewConflicts(account.id)}
          >
            Review conflicts ({account.conflictCount})
          </Button>
        )}

        <Button
          size="compact"
          variant="quiet"
          className="w-full !justify-start !px-0"
          disabled={busy}
          onClick={() => (requiresReconnect ? onReconnect(account.id) : onSync(account.id))}
        >
          {requiresReconnect ? (
            <LogIn className="size-icon-sm" aria-hidden="true" />
          ) : (
            <RefreshCw
              className={`size-icon-sm ${syncing ? "motion-safe:animate-spin" : ""}`}
              aria-hidden="true"
            />
          )}

          {requiresReconnect ? "Reconnect" : syncing ? "Syncing…" : "Sync now"}
        </Button>
      </div>
    </article>
  );
}
