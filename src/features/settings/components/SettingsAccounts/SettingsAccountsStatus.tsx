import { AlertCircle, CheckCircle2, CloudOff, RefreshCw } from "lucide-react";

import type { CalendarAccount } from "../../../accounts/account.types";
import { PROVIDER_TEXT } from "../../../calendars/calendarProviders";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatLastSync, formatLastSyncTimestamp } from "../../utils/formatLastSync";
import { Button } from "../../../../design-system/components";

interface SettingsAccountsStatusProps {
  account: CalendarAccount;
  syncing: boolean;
  reconnecting: boolean;
  disconnecting: boolean;
  disconnectStage?: string;
  onCancelDisconnect: () => void;
}

function partialNextStep({ provider, status, conflictCount, failedChangeCount }: CalendarAccount) {
  if (status === "revoked") return "Reconnect to finish.";
  if (conflictCount > 0) return "Review the conflict to finish.";
  if (failedChangeCount) return "Sync now to finish.";
  return `It finishes when ${provider === "google" ? "Google" : PROVIDER_TEXT[provider].service} can be reached.`;
}

export function SettingsAccountsStatus({
  account,
  syncing,
  reconnecting,
  disconnecting,
  disconnectStage,
  onCancelDisconnect,
}: SettingsAccountsStatusProps) {
  const dateFormat = useDateFormat();
  const timeFormat = useTimeFormat();

  const lastSync = account.lastSyncedAt
    ? formatLastSync(account.lastSyncedAt, dateFormat, timeFormat)
    : null;

  const lastSyncTimestamp = account.lastSyncedAt
    ? formatLastSyncTimestamp(account.lastSyncedAt, dateFormat, timeFormat)
    : undefined;

  const failed = account.failedCalendarCount ?? 0;
  const calendars = account.calendarCount ?? 0;
  const unreachable =
    account.syncErrorCode === "network_error" || account.syncErrorCode === "server_error";
  const unsent = account.failedChangeCount ?? 0;
  const pending = account.pendingCount - unsent;
  const partial = account.partialChangeCount ?? 0;
  const uncertain = account.uncertainChangeCount ?? 0;

  const operationLabel = reconnecting
    ? "Reconnecting…"
    : disconnecting
      ? disconnectStage === "waitingForSynchronization"
        ? "Waiting for synchronization…"
        : disconnectStage === "preparingDisconnect"
          ? "Preparing disconnect…"
          : disconnectStage === "removingLocalCredentialsAndData"
            ? "Removing account data…"
            : "Disconnecting…"
      : syncing
        ? "Synchronizing…"
        : null;

  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        {account.status === "revoked" ? (
          <>
            <AlertCircle className="size-icon-sm shrink-0 text-warning" aria-hidden="true" />
            <span className="text-warning">Reconnect required</span>
          </>
        ) : account.status === "attention" ? (
          <>
            <AlertCircle className="size-icon-sm shrink-0 text-warning" aria-hidden="true" />
            <span className="text-warning">Needs attention</span>
          </>
        ) : account.status === "offline" || (failed > 0 && failed >= calendars && unreachable) ? (
          <>
            <CloudOff className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
            <span className="text-secondary">Offline</span>
          </>
        ) : failed > 0 ? (
          <>
            <AlertCircle className="size-icon-sm shrink-0 text-warning" aria-hidden="true" />
            <span className="text-warning">
              {failed < calendars ? "Partially synced" : "Needs attention"}
            </span>
          </>
        ) : (
          <>
            <CheckCircle2 className="size-icon-sm shrink-0 text-success" aria-hidden="true" />
            <span className="text-success">Connected</span>
          </>
        )}
      </div>

      <p className="m-0 text-xs leading-normal text-secondary" title={lastSyncTimestamp}>
        {lastSync === "Unknown"
          ? "Last sync time unavailable"
          : lastSync
            ? `Last synced ${lastSync}`
            : "Not synchronized yet"}
      </p>

      {operationLabel && (
        <p className="m-0 flex min-w-0 items-center gap-1.5 text-xs text-secondary" role="status">
          <RefreshCw
            className="size-icon-sm shrink-0 motion-safe:animate-spin"
            aria-hidden="true"
          />
          <span>{operationLabel}</span>
        </p>
      )}

      {disconnecting &&
        (disconnectStage === "waitingForSynchronization" ||
          disconnectStage === "preparingDisconnect") && (
          <Button size="compact" variant="quiet" onClick={onCancelDisconnect}>
            Cancel disconnect
          </Button>
        )}

      {pending > 0 && (
        <p className="m-0 text-xs text-secondary">
          {pending} pending {pending === 1 ? "change" : "changes"}
          {uncertain > 0 &&
            `. ${uncertain} may already be ${PROVIDER_TEXT[account.provider].place}`}
        </p>
      )}

      {unsent > 0 && (
        <p className="m-0 text-xs text-danger">
          {unsent} {unsent === 1 ? "change" : "changes"} could not be sent
          <span className="block">Sync now tries again.</span>
        </p>
      )}

      {partial > 0 && (
        <p className="m-0 text-xs text-warning">
          {partial} {partial === 1 ? "change is" : "changes are"} only partly applied{" "}
          {PROVIDER_TEXT[account.provider].place}.{partialNextStep(account)}
        </p>
      )}

      {account.conflictCount > 0 && (
        <p className="m-0 text-xs text-warning">
          {account.conflictCount} synchronization{" "}
          {account.conflictCount === 1 ? "conflict" : "conflicts"}
        </p>
      )}

      {account.syncError && (
        <p className="m-0 break-words text-xs leading-normal text-danger" role="alert">
          {failed > 0 && `${failed} of ${calendars} calendars failing. `}
          {account.syncError}
        </p>
      )}
    </div>
  );
}
