import { useState } from "react";

import type { CalendarAccount } from "../../../accounts/account.types";
import { useCalendarAccountsController } from "../../../accounts/hooks/CalendarAccountsProvider";
import { Separator } from "../../../../design-system/components";
import { SettingsAccountsConnect } from "./SettingsAccountsConnect";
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
  const disconnecting =
    controller.operation?.kind === "disconnect" &&
    controller.operation.accountId === disconnectingAccount?.id;

  async function confirmDisconnect() {
    if (!disconnectingAccount) return;
    if (await controller.disconnect(disconnectingAccount.id)) setDisconnectingAccount(null);
  }

  return (
    <div id={SETTINGS_SEARCH_IDS.accounts} className="grid min-w-0">
      {controller.loading && controller.accounts.length === 0 && (
        <p className="m-0 py-2 text-xs text-secondary" role="status">
          Loading accounts…
        </p>
      )}
      {!controller.loading && controller.accounts.length === 0 && !controller.loadError && (
        <p className="m-0 py-2 text-xs text-secondary">No accounts connected.</p>
      )}
      {controller.loadError && (
        <p className="m-0 py-2 text-xs text-danger" role="alert">
          {controller.loadError}
        </p>
      )}
      {controller.accounts.map((account, index) => (
        <div key={account.id} className="min-w-0">
          {index > 0 && <Separator className="my-1" />}
          <SettingsAccountsItem
            account={account}
            operation={controller.operation}
            onSync={(id) => void controller.synchronize(id)}
            onReconnect={(id) => void controller.reconnect(id)}
            onDisconnect={setDisconnectingAccount}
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
      <Separator className="my-1" />
      <SettingsAccountsConnect
        setup={controller.setup}
        loading={controller.loading}
        operation={controller.operation}
        canceling={controller.canceling}
        onConnect={() => void controller.connect()}
        onCancel={() => void controller.cancel()}
      />
      <SettingsAccountsDisconnectDialog
        open={disconnectingAccount !== null}
        busy={Boolean(disconnecting)}
        onOpenChange={(open) => {
          if (!open) setDisconnectingAccount(null);
        }}
        onConfirm={() => void confirmDisconnect()}
      />
    </div>
  );
}
