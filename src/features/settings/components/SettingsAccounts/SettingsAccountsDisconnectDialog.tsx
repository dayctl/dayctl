import type { CalendarAccount } from "../../../accounts/account.types";
import { Button, Dialog } from "../../../../design-system/components";

interface SettingsAccountsDisconnectDialogProps {
  provider?: CalendarAccount["provider"];
  open: boolean;
  busy: boolean;
  cancellable: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function SettingsAccountsDisconnectDialog({
  provider,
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
      title={provider === "caldav" ? "Disconnect CalDAV account?" : "Disconnect Google account?"}
      description={
        provider === "caldav"
          ? "dayctl will remove this account, its password and its downloaded calendar data from this Mac. Nothing is deleted on the server."
          : "dayctl will remove this account and its downloaded calendar data from this Mac. Your Google calendars and events won't be deleted. Revoking Google access may affect other dayctl installations."
      }
      showCloseButton
    >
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
            Disconnect
          </Button>
        )}
      </div>
    </Dialog>
  );
}
