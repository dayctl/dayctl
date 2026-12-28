import type { ReactNode } from "react";

import { Button } from "../../../design-system/components";

interface AddCalendarFooterProps {
  busy?: boolean;
  error?: string | null;
  onBack?: () => void;
  onClose: () => void;
  children?: ReactNode;
}

export function AddCalendarFooter({
  busy = false,
  error,
  onBack,
  onClose,
  children,
}: AddCalendarFooterProps) {
  return (
    <>
      {error && (
        <p className="m-0 break-words text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="mt-2 flex items-center gap-2">
        {onBack && (
          <Button variant="quiet" className="-ml-3" disabled={busy} onClick={onBack}>
            Back
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="neutral" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          {children}
        </div>
      </div>
    </>
  );
}
