import type { CalendarAccount } from "../../../accounts/account.types";
import { Button, Dialog } from "../../../../design-system/components";

interface SettingsAccountsDisconnectDialogProps {
  provider?: CalendarAccount["provider"];
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function SettingsAccountsDisconnectDialog({
  provider,
  open,
  busy,
  onOpenChange,
  onConfirm,
}: SettingsAccountsDisconnectDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) onOpenChange(nextOpen);
      }}
      title={provider === "caldav" ? "Disconnect CalDAV account?" : "Disconnect Google account?"}
      description={
        provider === "caldav"
          ? "dayctl will remove this account, its password and its downloaded calendar data from this Mac. Nothing is deleted on the server."
          : "dayctl will remove this account and its downloaded calendar data from this Mac. Your Google calendars and events won't be deleted. Revoking Google access may affect other dayctl installations."
      }
      showCloseButton={false}
    >
      <div className="flex justify-end gap-2">
        <Button variant="quiet" disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button variant="danger" disabled={busy} onClick={onConfirm} primary>
          {busy ? "Disconnecting…" : "Disconnect"}
        </Button>
      </div>
    </Dialog>
  );
}
