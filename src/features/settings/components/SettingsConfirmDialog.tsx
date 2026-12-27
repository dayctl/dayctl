import { Button, Dialog } from "../../../design-system/components";

interface SettingsConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
  onCancel: () => void;
  keepFocus?: boolean;
}

export function SettingsConfirmDialog({
  open,
  title,
  description,
  action,
  onConfirm,
  onCancel,
  keepFocus = false,
}: SettingsConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && onCancel()}
      title={title}
      description={description}
      showCloseButton={false}
      onCloseAutoFocus={keepFocus ? (event) => event.preventDefault() : undefined}
    >
      <div className="flex justify-end gap-2">
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="accent" primary autoFocus onClick={onConfirm}>
          {action}
        </Button>
      </div>
    </Dialog>
  );
}
