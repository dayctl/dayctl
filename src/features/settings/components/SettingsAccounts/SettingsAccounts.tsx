import { CloudOff, Plus } from "lucide-react";
import { useState } from "react";

import type { CalendarAccount } from "../../../accounts/account.types";
import { useCalendarAccountsController } from "../../../accounts/hooks/CalendarAccountsProvider";
import { isSigningIn } from "../../../accounts/accountOperation";
import { useCalendarSetup } from "../../../calendars/setup/calendarSetupContext";
import { getPresetForServer } from "../../../calendars/setup/calendarServices";
import { Button } from "../../../../design-system/components";
import { SettingsAccountsDisconnectDialog } from "./SettingsAccountsDisconnectDialog";
import { SettingsAccountsItem } from "./SettingsAccountsItem";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsAccounts({
  onReviewConflicts,
}: {
  onReviewConflicts: (accountId: string) => void;
}) {
  const controller = useCalendarAccountsController();
  const [disconnectingAccount, setDisconnectingAccount] = useState<CalendarAccount | null>(null);
  const setup = useCalendarSetup();
  const unsent = disconnectingAccount
    ? disconnectingAccount.pendingCount +
      disconnectingAccount.conflictCount +
      (disconnectingAccount.pendingRenameCount ?? 0)
    : 0;
  const disconnecting =
    controller.operation?.kind === "disconnect" &&
    controller.operation.accountId === disconnectingAccount?.id;

  function reconnect({ id, provider, serverUrl, email, displayName }: CalendarAccount) {
    if (provider === "caldav") {
      const url = serverUrl ?? "";
      setup?.open({ id: "server", preset: getPresetForServer(url), url, username: email });
    } else if (provider === "ics") {
      setup?.open({ id: "subscription", name: displayName ?? email });
    } else {
      void controller.reconnect(id);
    }
  }

  function confirmDisconnect() {
    if (!disconnectingAccount) return;
    setDisconnectingAccount(null);
    void controller.disconnect(disconnectingAccount.id, unsent || undefined);
  }

  return (
    <div id={SETTINGS_SEARCH_IDS.accounts} className="grid min-w-0 gap-3">
      {controller.loading && controller.accounts.length === 0 && (
        <p className="m-0 py-2 text-xs text-secondary" role="status">
          Loading accounts…
        </p>
      )}
      {!controller.loading && controller.accounts.length === 0 && !controller.loadError && (
        <div className="settings-account justify-items-center text-center">
          <CloudOff className="size-icon-lg text-tertiary" aria-hidden="true" />
          <p className="m-0 text-sm font-medium text-primary">No accounts connected.</p>
          <p className="m-0 text-xs text-secondary">Events stay on this device.</p>
        </div>
      )}
      {controller.loadError && (
        <p className="m-0 py-2 text-xs text-danger" role="alert">
          {controller.loadError}
        </p>
      )}
      {controller.accounts.map((account) => (
        <div key={account.id} className="min-w-0">
          <SettingsAccountsItem
            account={account}
            operation={controller.operation}
            onSync={(id) => void controller.synchronize(id)}
            onReconnect={() => reconnect(account)}
            onDisconnect={setDisconnectingAccount}
            onCancelDisconnect={() => void controller.cancelDisconnect()}
            onReviewConflicts={onReviewConflicts}
          />
        </div>
      ))}

      {controller.operationError && (
        <p className="m-0 py-2 break-words text-xs text-danger" role="alert">
          {controller.operationError}
        </p>
      )}
      {controller.subscriptionError && (
        <p className="m-0 py-2 break-words text-xs text-secondary" role="status">
          {controller.subscriptionError}
        </p>
      )}
      {controller.notice && (
        <p className="m-0 py-2 break-words text-xs text-secondary" role="status">
          {controller.notice}
        </p>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {setup && (
          <Button disabled={controller.operation !== null} onClick={() => setup.open()}>
            <Plus className="size-icon-md" aria-hidden="true" />
            Add calendar
          </Button>
        )}
        {isSigningIn(controller.operation) && (
          <Button
            variant="quiet"
            disabled={controller.canceling}
            onClick={() => void controller.cancel()}
          >
            {controller.canceling ? "Canceling…" : "Cancel sign-in"}
          </Button>
        )}
      </div>
      <SettingsAccountsDisconnectDialog
        provider={disconnectingAccount?.provider}
        unsent={unsent}
        open={disconnectingAccount !== null}
        busy={Boolean(disconnecting)}
        cancellable={
          controller.operation?.kind === "disconnect" &&
          (controller.operation.stage === "waitingForSynchronization" ||
            controller.operation.stage === "preparingDisconnect")
        }
        onOpenChange={(open) => {
          if (!open) setDisconnectingAccount(null);
        }}
        onConfirm={() => void confirmDisconnect()}
        onCancel={() => void controller.cancelDisconnect()}
      />
    </div>
  );
}
