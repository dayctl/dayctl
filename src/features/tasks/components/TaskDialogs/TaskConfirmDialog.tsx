import { useState } from "react";

import { Button, Dialog } from "../../../../design-system/components";

interface TaskConfirmDialogProps {
  title: string;
  description: string;
  action: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

export function TaskConfirmDialog({
  title,
  description,
  action,
  onConfirm,
  onClose,
}: TaskConfirmDialogProps) {
  const [failed, setFailed] = useState(false);

  async function confirm() {
    try {
      await onConfirm();
      onClose();
    } catch {
      setFailed(true);
    }
  }

  return (
    <Dialog
      open
      title={title}
      description={description}
      showCloseButton={false}
      onOpenChange={(open) => !open && onClose()}
    >
      {failed && (
        <p className="text-sm text-danger" role="alert">
          The change could not be saved.
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="danger" primary onClick={() => void confirm()}>
          {action}
        </Button>
      </div>
    </Dialog>
  );
}
