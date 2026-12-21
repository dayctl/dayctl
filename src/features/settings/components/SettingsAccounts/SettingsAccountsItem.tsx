import { LogIn, MoreHorizontal, RefreshCw, Server } from "lucide-react";

import type { AccountOperation, CalendarAccount } from "../../../accounts/account.types";
import { Button, DropdownMenu } from "../../../../design-system/components";
import { SettingsAccountsStatus } from "./SettingsAccountsStatus";
import { SettingsAccountsGoogleIcon } from "./SettingsAccountsGoogleIcon";

function serverHost(url: string | null | undefined) {
  try {
    return url ? new URL(url).host : "";
  } catch {
    return "";
  }
}

interface SettingsAccountsItemProps {
  account: CalendarAccount;
  operation: AccountOperation | null;
  onSync: (accountId: string) => void;
  onReconnect: (accountId: string) => void;
  onDisconnect: (account: CalendarAccount) => void;
  onCancelDisconnect: () => void;
  onReviewConflicts: (accountId: string) => void;
}

export function SettingsAccountsItem({
  account,
  operation,
  onSync,
  onReconnect,
  onDisconnect,
  onCancelDisconnect,
  onReviewConflicts,
}: SettingsAccountsItemProps) {
  const syncing = operation?.kind === "sync" && operation.accountId === account.id;

  const reconnecting = operation?.kind === "reconnect" && operation.accountId === account.id;

  const disconnecting = operation?.kind === "disconnect" && operation.accountId === account.id;

  const busy = operation !== null;
  const calDav = account.provider === "caldav";
  const requiresReconnect = account.status === "revoked";
  const canReconnect = requiresReconnect || account.status === "attention";

  const identity = account.displayName?.trim();
  const host = serverHost(account.serverUrl);

  return (
    <article
      className="settings-account"
      aria-label={`${account.email} ${calDav ? "CalDAV" : "Google"} account`}
    >
      <header className="flex min-w-0 items-center gap-3">
        <span className="settings-account__icon">
          {calDav ? (
            <Server className="size-icon-md text-secondary" aria-hidden="true" />
          ) : (
            <SettingsAccountsGoogleIcon />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-sm font-semibold text-primary" title={account.email}>
            {account.email}
          </p>
          <p className="m-0 truncate text-xs text-secondary">
            {[calDav ? "CalDAV" : "Google Calendar", identity, host].filter(Boolean).join(" · ")}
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
      </header>

      <SettingsAccountsStatus
        account={account}
        syncing={syncing}
        reconnecting={reconnecting}
        disconnecting={disconnecting}
        disconnectStage={
          operation?.kind === "disconnect" && operation.accountId === account.id
            ? operation.stage
            : undefined
        }
        onCancelDisconnect={onCancelDisconnect}
      />

      <div className="flex min-w-0 flex-wrap gap-2">
        <Button
          size="compact"
          variant={requiresReconnect ? "accent" : "neutral"}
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

        {account.conflictCount > 0 && (
          <Button size="compact" onClick={() => onReviewConflicts(account.id)}>
            Review conflicts ({account.conflictCount})
          </Button>
        )}
      </div>
    </article>
  );
}
