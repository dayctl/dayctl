import { Pencil } from "lucide-react";

import { Button } from "../../../../design-system/components";

interface EventDetailsEditButtonProps {
  editable: boolean;
  showVimHints: boolean;
  disabled: boolean;
  onEdit: () => void;
}

export function EventDetailsEditButton({
  editable,
  showVimHints,
  disabled,
  onEdit,
}: EventDetailsEditButtonProps) {
  if (!editable) {
    return <p className="m-0 text-sm text-secondary">Google doesn’t allow editing this event.</p>;
  }

  return (
    <Button
      variant="neutral"
      size="compact"
      aria-label="Edit event"
      title={showVimHints ? "Edit event (e)" : "Edit event"}
      aria-keyshortcuts={showVimHints ? "E" : undefined}
      disabled={disabled}
      onClick={onEdit}
    >
      <Pencil className="size-icon-sm" aria-hidden="true" />
      Edit
      {showVimHints && (
        <kbd
          className="font-mono text-xs font-normal opacity-60 pointer-coarse:hidden"
          aria-hidden="true"
        >
          e
        </kbd>
      )}
    </Button>
  );
}
