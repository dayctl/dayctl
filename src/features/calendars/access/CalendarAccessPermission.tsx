import { Button } from "../../../design-system/components";
import { useOptionalCalendarAccounts } from "../../accounts/hooks/CalendarAccountsProvider";
import { CalendarPrivacyLink } from "../CalendarPrivacyLink";

interface CalendarAccessPermissionProps {
  accountId: string | null;
  onClose: () => void;
}

export function CalendarAccessPermission({ accountId, onClose }: CalendarAccessPermissionProps) {
  const accounts = useOptionalCalendarAccounts();
  const waiting = accounts?.operation?.kind === "reconnect";

  return (
    <div className="grid gap-4 text-sm">
      <CalendarPrivacyLink />
      {accounts?.operationError && (
        <p className="m-0 break-words text-danger" role="alert">
          {accounts.operationError}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          onClick={() => {
            if (waiting) void accounts.cancel();
            onClose();
          }}
        >
          Cancel
        </Button>
        {accountId && (
          <Button
            variant="accent"
            primary
            disabled={Boolean(accounts?.operation)}
            onClick={() => void accounts?.reconnect(accountId, true)}
          >
            {waiting ? "Waiting for Google…" : "Allow in browser"}
          </Button>
        )}
      </div>
    </div>
  );
}
