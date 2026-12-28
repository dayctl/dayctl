import type { CalendarAccount } from "../../../accounts/account.types";
import { PROVIDER_TEXT } from "../../../calendars/calendarProviders";
import { Button, Dialog } from "../../../../design-system/components";

interface SettingsAccountsDisconnectDialogProps {
  provider?: CalendarAccount["provider"];
  unsent: number;
  open: boolean;
  busy: boolean;
  cancellable: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function SettingsAccountsDisconnectDialog({
  provider,
  unsent,
  open,
  busy,
  cancellable,
  onOpenChange,
  onConfirm,
  onCancel,
}: SettingsAccountsDisconnectDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Disconnect ${provider ? `${PROVIDER_TEXT[provider].name} ` : ""}account?`}
      description={
        provider === "google"
          ? "dayctl will remove this account and its downloaded calendar data from this Mac. Your Google calendars and events won't be deleted. Revoking Google access may affect other dayctl installations."
          : provider === "ics"
            ? "dayctl will remove this subscription and its downloaded events from this Mac. Nothing changes for the calendar's owner."
            : provider === "outlook"
              ? "dayctl will remove this account and its downloaded calendar data from this Mac. Your Outlook calendars and events won't be deleted."
              : "dayctl will remove this account, its password and its downloaded calendar data from this Mac. Nothing is deleted on the server."
      }
      showCloseButton
    >
      {!busy && unsent > 0 && (
        <p className="m-0 mb-4 text-sm text-danger" role="alert">
          {unsent} {unsent === 1 ? "change has" : "changes have"} not been sent. Disconnecting
          discards {unsent === 1 ? "it" : "them"} permanently.
        </p>
      )}
      <div className="flex justify-end gap-2">
        {busy && cancellable ? (
          <Button variant="quiet" onClick={onCancel}>
            Cancel disconnect
          </Button>
        ) : (
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            {busy ? "Close" : "Cancel"}
          </Button>
        )}
        {!busy && (
          <Button variant="danger" onClick={onConfirm} primary>
            {unsent > 0 ? "Discard and disconnect" : "Disconnect"}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
