import type { AccountOperation, GoogleSetupStatus } from "../../../accounts/account.types";
import { Button, DropdownMenu } from "../../../../design-system/components";

interface SettingsAccountsConnectProps {
  setup: GoogleSetupStatus | null;
  loading: boolean;
  operation: AccountOperation | null;
  canceling: boolean;
  calDavAvailable: boolean;
  onConnectGoogle: () => void;
  onConnectCalDav: () => void;
  onCancel: () => void;
}

export function SettingsAccountsConnect({
  setup,
  loading,
  operation,
  canceling,
  calDavAvailable,
  onConnectGoogle,
  onConnectCalDav,
  onCancel,
}: SettingsAccountsConnectProps) {
  const authorizing = operation?.kind === "connect" || operation?.kind === "reconnect";

  if (loading && !setup) {
    return (
      <p className="m-0 py-2 text-xs text-secondary" role="status">
        Checking account providers…
      </p>
    );
  }

  const googleAvailable = Boolean(setup?.configured);

  return (
    <div className="grid min-w-0 gap-2 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {(googleAvailable || calDavAvailable) && (
          <DropdownMenu
            label={authorizing ? "Waiting for Google…" : "Add account"}
            disabled={operation !== null}
            items={[
              {
                label: "Google Calendar",
                disabled: !googleAvailable,
                onSelect: onConnectGoogle,
              },
              { label: "CalDAV server", disabled: !calDavAvailable, onSelect: onConnectCalDav },
            ]}
          />
        )}
        {authorizing && (
          <Button size="compact" variant="quiet" disabled={canceling} onClick={onCancel}>
            {canceling ? "Canceling…" : "Cancel"}
          </Button>
        )}
      </div>
      {!googleAvailable && (
        <p className="m-0 text-xs text-secondary">Google Calendar is unavailable in this build.</p>
      )}
      <p className="m-0 text-xs text-secondary">
        Calendars on this Mac need no account. Add one from the sidebar.
      </p>
    </div>
  );
}
