import { CloudOff } from "lucide-react";
import { useState } from "react";

import type { CalendarAccount } from "../../../accounts/account.types";
import { useCalendarAccountsController } from "../../../accounts/hooks/CalendarAccountsProvider";
import { SettingsSection } from "../SettingsSection";
import { SettingsAccountsCalDavDialog } from "./SettingsAccountsCalDavDialog";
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
  const [calDavLogin, setCalDavLogin] = useState<{ url: string; username: string } | null>(null);
  const calDavAvailable = controller.providers.some(
    (info) => info.provider === "caldav" && info.availability.available,
  );
  const disconnecting =
    controller.operation?.kind === "disconnect" &&
    controller.operation.accountId === disconnectingAccount?.id;

  function confirmDisconnect() {
    if (!disconnectingAccount) return;
    setDisconnectingAccount(null);
    void controller.disconnect(disconnectingAccount.id);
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
            onReconnect={(id) => {
              if (account.provider === "caldav")
                setCalDavLogin({ url: account.serverUrl ?? "", username: account.email });
              else void controller.reconnect(id);
            }}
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
      <SettingsSection title="Connect">
        <SettingsAccountsConnect
          setup={controller.setup}
          loading={controller.loading}
          operation={controller.operation}
          canceling={controller.canceling}
          calDavAvailable={calDavAvailable}
          onConnectGoogle={() => void controller.connect()}
          onConnectCalDav={() => setCalDavLogin({ url: "", username: "" })}
          onCancel={() => void controller.cancel()}
        />
      </SettingsSection>
      {calDavLogin && (
        <SettingsAccountsCalDavDialog
          initial={calDavLogin}
          busy={controller.operation?.kind === "connectCalDav"}
          error={controller.operationError}
          onClose={() => setCalDavLogin(null)}
          onSubmit={controller.connectCalDav}
        />
      )}
      <SettingsAccountsDisconnectDialog
        provider={disconnectingAccount?.provider}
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
