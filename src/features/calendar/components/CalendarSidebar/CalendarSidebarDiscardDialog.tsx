import { useState } from "react";
import type { DialogContentProps } from "@radix-ui/react-dialog";

import { Button, Dialog } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";

interface CalendarSidebarDiscardDialogProps {
  calendar: Calendar;
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
  onCloseAutoFocus: DialogContentProps["onCloseAutoFocus"];
}

export function CalendarSidebarDiscardDialog({
  calendar,
  onConfirm,
  onClose,
  onCloseAutoFocus,
}: CalendarSidebarDiscardDialogProps) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm() {
    setBusy(true);
    const removed = await onConfirm();
    setBusy(false);
    if (removed) onClose();
    else setFailed(true);
  }

  return (
    <Dialog
      open
      title={`Remove ${calendar.name}?`}
      description="This calendar is no longer shared with you. Only your changes that were never sent are still here. Removing the calendar deletes them for good."
      showCloseButton={false}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      {failed && (
        <p className="m-0 mb-4 text-sm text-danger" role="alert">
          Unable to remove this calendar.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onClose}>
          Keep calendar
        </Button>
        <Button variant="danger" primary disabled={busy} onClick={() => void confirm()}>
          Delete changes and remove
        </Button>
      </div>
    </Dialog>
  );
}
